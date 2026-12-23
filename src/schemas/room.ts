import { z } from "zod";
import { ItemIdSchema, requireUniqueIds } from "./item-id";
import { ExternalLinkSchema } from "./links";
import { ImageUrlSchema, VideoUrlSchema } from "./media";

const CardBase = z.object({
  id: ItemIdSchema,
  fx: z.number().min(0).max(1),
  fy: z.number().min(0).max(1),
  rot: z.number().min(-8).max(8),
  pinType: z.enum(["pin", "pin-signal", "tape", "none"]).default("pin"),
});

const PolaroidSchema = CardBase.extend({
  type: z.literal("polaroid"),
  image: z.object({ url: ImageUrlSchema, alt: z.string() }).nullable(),
  tint: z.enum(["rg1", "rg2", "rg3", "rg4", "rg5", "rg6"]),
  tag: z.string().max(20),
  caption: z.string().max(60),
  subCaption: z.string().max(40),
});

/* A reel on the pinboard, set up the same way as a work board project: usually a
   YouTube, Instagram or LinkedIn link that supplies the card's still and plays in a
   pop-up, or an uploaded video for a reel that lives nowhere public. An uploaded
   cover outranks the link's still. */
const VideoCardSchema = CardBase.extend({
  type: z.literal("video"),
  href: ExternalLinkSchema.nullable().default(null),
  video: z
    .object({ url: VideoUrlSchema, poster: ImageUrlSchema.optional() })
    .nullable()
    .default(null),
  image: z.object({ url: ImageUrlSchema, alt: z.string() }).nullable().default(null),
  tint: z.enum(["rg1", "rg2", "rg3", "rg4", "rg5", "rg6"]).default("rg1"),
  tag: z.string().max(20).default("Reel"),
  caption: z.string().max(60),
  subCaption: z.string().max(40),
});

const StickyNoteSchema = CardBase.extend({
  type: z.literal("note"),
  color: z.enum(["ember", "signal"]),
  kicker: z.string().max(20),
  text: z.string().max(140),
});

const QuoteSchema = CardBase.extend({
  type: z.literal("quote"),
  text: z.string().max(200),
  attribution: z.string().max(60),
});

const InstagramCardSchema = CardBase.extend({
  type: z.literal("ig"),
  handle: z.string().max(30),
  tiles: z.array(z.enum(["rg1", "rg2", "rg3", "rg4", "rg5", "rg6"])).length(6),
  ctaLabel: z.string().max(40),
  ctaHref: ExternalLinkSchema,
});

const TagClusterCardSchema = CardBase.extend({
  type: z.literal("tags"),
  kicker: z.string().max(40),
  tags: z
    .array(
      z.object({
        label: z.string().max(20),
        tint: z.enum(["default", "ember", "signal"]).default("default"),
      }),
    )
    .max(12),
});

export const RoomSchema = z.object({
  teaser: z
    .object({
      eyebrow: z.string().max(40),
      heading: z.string().max(80),
      headingAccent: z.string().max(60),
      description: z.string().max(260),
      ctaLabel: z.string().max(60),
      stamp: z.string().max(40),
      image: z.object({ url: ImageUrlSchema, alt: z.string() }).nullable().default(null),
      // A photo framed for a phone, where the card runs the full width of the screen.
      // Without one, phones show the photo above.
      imageMobile: z.object({ url: ImageUrlSchema, alt: z.string() }).nullable().default(null),
    })
    .default({
      eyebrow: "Off the clock",
      heading: "There's more in the",
      headingAccent: "cutting room.",
      description: "Bike rides, frames worth keeping and the ideas that feed the work.",
      ctaLabel: "Open the Drawing Room",
      stamp: "Private archive",
      image: null,
      imageMobile: null,
    }),
  eyebrow: z.string().max(40).default("Off the clock"),
  title: z.string().max(80).default("Mood board"),
  intro: z.string().max(240),
  shuffleLabel: z.string().max(40).default("Shuffle the board"),
  resetLabel: z.string().max(30).default("Reset"),
  closeEyebrow: z.string().max(40).default("That's the room"),
  closeHeading: z.string().max(80).default("Back to business?"),
  closeCtaLabel: z.string().max(40).default("Back to the portfolio"),
  allowDrag: z.boolean().default(true),
  showShuffle: z.boolean().default(true),
  cards: z
    .array(
      z.discriminatedUnion("type", [
        PolaroidSchema,
        VideoCardSchema,
        StickyNoteSchema,
        QuoteSchema,
        InstagramCardSchema,
        TagClusterCardSchema,
      ]),
    )
    .max(30)
    .superRefine(requireUniqueIds),
});

export type Room = z.infer<typeof RoomSchema>;
