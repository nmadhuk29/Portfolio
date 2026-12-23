import { findEmbeddedMediaImage, getInstagramShortcode } from "@/lib/instagram";
import { proxyThumbnail } from "@/lib/thumb-proxy";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return proxyThumbnail(request, {
    site: "Instagram",
    badLinkMessage: "Not an Instagram post or reel link.",
    getPostId: getInstagramShortcode,
    embedUrl: (shortcode) => `https://www.instagram.com/p/${shortcode}/embed/`,
    pageDomains: ["instagram.com"],
    imageDomains: ["cdninstagram.com", "fbcdn.net"],
    // Instagram's embed page carries no `og:image`; the still is an <img> it renders.
    findImage: findEmbeddedMediaImage,
  });
}
