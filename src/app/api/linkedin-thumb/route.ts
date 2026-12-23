import { getLinkedInUrn } from "@/lib/linkedin";
import { proxyThumbnail } from "@/lib/thumb-proxy";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return proxyThumbnail(request, {
    site: "LinkedIn",
    badLinkMessage: "Not a LinkedIn post link.",
    getPostId: getLinkedInUrn,
    embedUrl: (urn) => `https://www.linkedin.com/embed/feed/update/${urn}`,
    pageDomains: ["linkedin.com"],
    imageDomains: ["licdn.com"],
  });
}
