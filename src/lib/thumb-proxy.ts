import { getCloudflareContext } from "@opennextjs/cloudflare";

/* The LinkedIn and Instagram thumbnail routes are public and each request makes the
   Worker fetch two remote resources, so without a ceiling anyone could use them to burn
   the Worker's CPU and request quota. Three limits sit in front of both routes. */

// A real post link is well under 300 characters.
const MAX_TARGET_URL_LENGTH = 2048;
// ponytail: counted per Worker isolate, not globally. The per-IP rate limit is the real guard;
// this only stops one isolate from holding a pile-up of slow upstream fetches at once.
// Move to a Durable Object counter if upstream starts rate-limiting us across isolates.
const MAX_IN_FLIGHT = 6;
let inFlight = 0;

async function withinRateLimit(request: Request) {
  /* The Studio's Vercel deployment builds these routes too but has no rate limiter, and only
     the owner's preview ever asks it for a thumbnail. So there they serve the owner alone. */
  if (process.env.VERCEL) {
    const { getOwner } = await import("@/auth");
    return (await getOwner()) !== null;
  }
  let limiter: RateLimit | undefined;
  try {
    limiter = getCloudflareContext().env.THUMB_RATE_LIMITER;
  } catch {
    // Not inside a Worker request (`next dev` / `next start`); nothing to rate limit with.
    return true;
  }
  if (!limiter) return true;
  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  return (await limiter.limit({ key })).success;
}

/* Cloudflare never keeps a Worker's own responses in its CDN cache, whatever their
   Cache-Control says, so every visitor without the still in their browser cache waited
   on two upstream fetches (a second or more) per LinkedIn/Instagram card. The colo's
   edge cache answers repeats instead. Null outside a Worker (`next dev`, Vercel). */
function edgeCache() {
  try {
    const { ctx } = getCloudflareContext();
    // `caches.default` is Workers-only; the DOM typings the app also loads lack it.
    const cache = "default" in caches ? caches.default : null;
    return cache instanceof Cache ? { cache, ctx } : null;
  } catch {
    return null;
  }
}

/** Runs `lookup` only if the request passes the size, per-IP rate and concurrency limits.
    A still already in the edge cache is served from there, ahead of every limit. */
async function withThumbLimits(request: Request, lookup: () => Promise<Response>) {
  const target = new URL(request.url).searchParams.get("url") ?? "";
  if (target.length > MAX_TARGET_URL_LENGTH) {
    return new Response("Link too long.", { status: 414 });
  }
  const edge = edgeCache();
  const cached = await edge?.cache.match(request);
  if (cached) return cached;

  const response = await limitedLookup(request, lookup);
  // Only real stills: a failure stays short-lived so a fixed post shows up soon.
  if (edge && response.ok) edge.ctx.waitUntil(edge.cache.put(request, response.clone()));
  return response;
}

async function limitedLookup(request: Request, lookup: () => Promise<Response>) {
  if (!(await withinRateLimit(request))) {
    return new Response("Too many requests.", { status: 429, headers: { "retry-after": "60" } });
  }
  if (inFlight >= MAX_IN_FLIGHT) {
    return new Response("Busy, try again shortly.", {
      status: 503,
      headers: { "retry-after": "5" },
    });
  }

  inFlight += 1;
  try {
    return await lookup();
  } finally {
    inFlight -= 1;
  }
}

const MAX_REDIRECTS = 3;

/** Fetches `url`, following at most three redirects by hand. Every address along the way,
    the first included, must be https and pass `isAllowed`; otherwise this resolves to null.
    `redirect: "follow"` would let the upstream send the Worker anywhere, internal or not. */
async function fetchAllowed(
  url: URL,
  isAllowed: (url: URL) => boolean,
  init: RequestInit,
): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    // The default port only: an allowed host on another port is a different service.
    if (current.protocol !== "https:" || current.port !== "" || !isAllowed(current)) return null;
    const response = await fetch(current, { ...init, redirect: "manual" });
    if (response.status < 300 || response.status > 399) return response;

    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) return null;
    current = new URL(location, current);
  }
  return null;
}

/* The upstream's Content-Type is served back from this site's own origin, so only plain
   raster formats are passed on: an `image/svg+xml` answer would be a document that can run
   script here. Returns the bare type to send, or null to refuse the image. */
const RASTER_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

function rasterImageType(contentType: string | null) {
  const type = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return RASTER_TYPES.has(type) ? type : null;
}

/* Both helpers count the bytes actually received. `Content-Length` is only the
   upstream's claim: it can be missing, or wrong, and a body can run on past it. */

async function readUpTo(body: ReadableStream<Uint8Array>, maxBytes: number) {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let overflow = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > maxBytes) {
      overflow = true;
      await reader.cancel();
      break;
    }
    chunks.push(value);
    size += value.byteLength;
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes, overflow };
}

// Real post and embed pages run 100-270KB, with the tags we look for inside the first 32KB.
const MAX_HTML_BYTES = 512 * 1024;

/** The page's first 512KB as text; anything past that is never downloaded. */
async function readHtmlPrefix(response: Response) {
  if (!response.body) return "";
  const { bytes } = await readUpTo(response.body, MAX_HTML_BYTES);
  return new TextDecoder().decode(bytes);
}

/** The whole body, or null as soon as it passes `maxBytes`. */
async function readCappedBody(response: Response, maxBytes: number) {
  if (!response.body || Number(response.headers.get("content-length") ?? 0) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const { bytes, overflow } = await readUpTo(response.body, maxBytes);
  return overflow ? null : bytes;
}

/** Where one site keeps a post's still, and which of its hosts may be asked for it. */
type ThumbnailSource = Readonly<{
  site: string;
  /** Answer to a link that is not one of the site's posts. */
  badLinkMessage: string;
  getPostId: (link: string) => string | null;
  /** The embed page, not the post itself: it is meant to be fetched by other sites, so it
      answers without a signed-in session. */
  embedUrl: (postId: string) => string;
  /** Domains the page may come from, subdomains included. */
  pageDomains: readonly string[];
  /** Domains the image may come from: a tampered page must not point the Worker elsewhere. */
  imageDomains: readonly string[];
  /** Tried before the page's `og:image`, for a site whose embed page has none. */
  findImage?: (html: string) => string | undefined;
}>;

const OG_IMAGE_PATTERN =
  /<meta[^>]{1,2000}(?:property|name)=["']og:image(?::secure_url)?["'][^>]{1,2000}content=["']([^"']+)["']|<meta[^>]{1,2000}content=["']([^"']+)["'][^>]{1,2000}(?:property|name)=["']og:image(?::secure_url)?["']/i;

const FETCH_TIMEOUT_MS = 6000;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function withTimeout(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, cancel: () => clearTimeout(timer) };
}

function isOnDomain({ hostname }: URL, domains: readonly string[]) {
  return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

// Signed media URLs sit HTML-escaped in the markup, so `&` arrives as `&amp;`. Passed straight
// to fetch that breaks the signature and the image 404s upstream.
function decodeHtmlEntities(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

const describeRefusal = (response: Response | null) =>
  response ? `HTTP ${response.status}` : "redirect refused or too many hops";

async function lookupThumbnail(request: Request, source: ThumbnailSource) {
  const link = new URL(request.url).searchParams.get("url");
  const postId = link ? source.getPostId(link) : null;
  if (!postId) return new Response(source.badLinkMessage, { status: 400 });

  /* Every failure is logged: the card quietly falls back to its cover, so the log (Workers Logs)
     is the only place a change on the site's side that breaks every thumbnail shows up. */
  const unavailable = (message: string, cause?: unknown) => {
    console.warn(`${source.site} thumbnail for ${postId}: ${message}`, cause ?? "");
    return new Response(message, {
      status: 404,
      headers: { "cache-control": "public, max-age=300" },
    });
  };

  const page = withTimeout(FETCH_TIMEOUT_MS);
  let html: string;
  try {
    const response = await fetchAllowed(
      new URL(source.embedUrl(postId)),
      (url) => isOnDomain(url, source.pageDomains),
      {
        signal: page.signal,
        headers: {
          // Says what this is - a link preview - the way a chat app's unfurler does.
          "user-agent":
            "Mozilla/5.0 (compatible; MadhuEditLinkPreview/1.0; +https://nmadhukumar.com)",
          accept: "text/html",
        },
      },
    );
    if (!response?.ok) return unavailable("Post page unavailable.", describeRefusal(response));
    html = await readHtmlPrefix(response);
  } catch (error) {
    return unavailable("Post page unavailable.", error);
  } finally {
    page.cancel();
  }

  const ogMatch = OG_IMAGE_PATTERN.exec(html);
  const rawImageUrl = source.findImage?.(html) ?? ogMatch?.[1] ?? ogMatch?.[2];
  if (!rawImageUrl) return unavailable("No preview image found.");
  let imageUrl: URL;
  try {
    imageUrl = new URL(decodeHtmlEntities(rawImageUrl));
  } catch (error) {
    return unavailable("No preview image found.", error);
  }

  const image = withTimeout(FETCH_TIMEOUT_MS);
  try {
    const response = await fetchAllowed(imageUrl, (url) => isOnDomain(url, source.imageDomains), {
      signal: image.signal,
    });
    if (!response?.ok) return unavailable("Preview image unavailable.", describeRefusal(response));
    const contentType = rasterImageType(response.headers.get("content-type"));
    if (!contentType) {
      await response.body?.cancel();
      return unavailable("Preview image unavailable.");
    }
    const body = await readCappedBody(response, MAX_IMAGE_BYTES);
    if (!body) return unavailable("Preview image too large.");
    return new Response(body, {
      status: 200,
      headers: {
        "content-type": contentType,
        // A post's image never changes once published, so it can be held for a long while.
        "cache-control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
      },
    });
  } catch (error) {
    return unavailable("Preview image unavailable.", error);
  } finally {
    image.cancel();
  }
}

/** Streams a post's still back through this site's own origin, so the browser never talks to
    the other site. Any failure answers 404, which a card treats like having no still. */
export function proxyThumbnail(request: Request, source: ThumbnailSource) {
  return withThumbLimits(request, () => lookupThumbnail(request, source));
}
