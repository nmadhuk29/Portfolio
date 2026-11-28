import type { Metadata, Viewport } from "next";
import { MoodBoard } from "@/components/public/MoodBoard";
import { getAbout, getContact, getRoom, getSettings } from "@/lib/content";
import { shareImageFor } from "@/lib/share-image";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, about] = await Promise.all([getSettings(), getAbout()]);
  const description = `A visual sketchbook from ${settings.seo.title}.`;
  const shareImage = shareImageFor(settings.seo.ogImage, about.portrait);

  return {
    title: "The Drawing Room",
    description,
    alternates: { canonical: "/room" },
    openGraph: {
      title: `The Drawing Room | ${settings.seo.title}`,
      description,
      url: "/room",
      ...(shareImage ? { images: [shareImage.url] } : {}),
    },
  };
}

/* Phones get the sketchbook layout (mobile.css) at their real width, as on the home
   page, instead of the public layout's pinned 1280px artboard. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function DrawingRoomPage() {
  const [room, settings, contact] = await Promise.all([getRoom(), getSettings(), getContact()]);
  return <MoodBoard data={room} fallbackImage={settings.fallbackImage} contact={contact} />;
}
