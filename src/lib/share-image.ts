import { uploadKey } from "@/lib/media-src";
import { realImage } from "@/lib/placeholders";

type Picture = Readonly<{ url: string }> | null | undefined;

export type ShareImage = Readonly<{
  url: string;
  /** True when no share image is set and the About portrait stands in for it. */
  fromPortrait: boolean;
}>;

// Link previews want a 1.91:1 landscape picture; the portrait is upright, so
// Cloudflare crops it around its subject instead of the preview squashing it.
const shareCrop = "width=1200,height=630,fit=cover,gravity=auto,quality=85,format=jpeg";

/** The picture link previews show: the uploaded share image, else the About portrait. */
export function shareImageFor(ogImage: Picture, portrait: Picture): ShareImage | null {
  const own = realImage(ogImage);
  if (own) return { url: own.url, fromPortrait: false };

  const photo = realImage(portrait);
  if (!photo) return null;
  const mediaUrl = process.env.NEXT_PUBLIC_MEDIA_URL;
  const key = uploadKey(photo.url);
  return {
    url: mediaUrl && key ? `${mediaUrl}/cdn-cgi/image/${shareCrop}/${key}` : photo.url,
    fromPortrait: true,
  };
}
