"use server";

import { revalidatePath } from "next/cache";
import { Prisma, Status } from "@/generated/prisma/client";
import { requireOwner } from "@/auth";
import { sectionDefaults } from "@/lib/content";
import { getDb } from "@/lib/db";
import { toInputJson } from "@/lib/input-json";
import { shareMediaReferenceLock } from "@/lib/media-usage";
import { publicPaths, refreshLiveSite, expireContentCache } from "@/lib/revalidate";
import { sectionKeys } from "@/lib/sections";
import type { PublishResult, RevertResult } from "@/actions/publish-types";

function toSectionInputJson(value: unknown): Prisma.InputJsonObject {
  if (value === null || Array.isArray(value) || typeof value !== "object") {
    throw new Error("Section data must be a JSON object.");
  }
  return toInputJson(value);
}

function revalidatePublishedContent() {
  for (const key of sectionKeys) expireContentCache(key);
  for (const path of publicPaths) revalidatePath(path, "layout");
  revalidatePath("/studio", "layout");
}

export async function publishAll(): Promise<PublishResult> {
  try {
    const user = await requireOwner();
    const publishedSections = await getDb().$transaction(async (tx) => {
      // Copying rows can add a reference to an upload, so a file delete must not run alongside.
      await shareMediaReferenceLock(tx);
      const drafts = await tx.section.findMany({
        where: { key: { in: [...sectionKeys] }, status: Status.DRAFT },
      });
      const draftsByKey = new Map(drafts.map((draft) => [draft.key, draft]));

      let count = 0;

      for (const key of sectionKeys) {
        // A section added since the last seed has no draft row until it is first
        // edited. Publishing its shipped defaults is what puts both rows on the
        // record, rather than refusing to publish the whole site over it.
        const draft = draftsByKey.get(key);
        const data = toSectionInputJson(draft ? draft.data : await sectionDefaults(key));

        if (!draft) {
          await tx.section.upsert({
            where: { key_status: { key, status: Status.DRAFT } },
            create: { key, status: Status.DRAFT, data, updatedBy: user.id },
            update: { data, updatedBy: user.id },
          });
        }

        await tx.section.upsert({
          where: { key_status: { key, status: Status.PUBLISHED } },
          create: { key, status: Status.PUBLISHED, data, updatedBy: user.id },
          update: { data, updatedBy: user.id },
        });
        count += 1;
      }

      await tx.activity.create({
        data: { kind: "publish", section: "all", message: "Site published" },
      });
      return count;
    });

    revalidatePublishedContent();
    // Reverting only rewrites drafts, so publishing is the one action the live site has to hear about.
    return { ok: true, publishedSections, liveRefreshed: await refreshLiveSite() };
  } catch {
    return { ok: false, error: "Could not publish the site. Please try again." };
  }
}

/* The publish itself went through but the live site's cache did not clear. Retrying just that
   step leaves the content and the activity log alone, and still works once the drafts match
   the published rows (when the Publish button has nothing left to publish). */
export async function retryLiveRefresh(): Promise<boolean> {
  try {
    await requireOwner();
  } catch {
    return false;
  }
  return refreshLiveSite();
}

export async function revertDraftsToPublished(): Promise<RevertResult> {
  try {
    const user = await requireOwner();
    const revertedSections = await getDb().$transaction(async (tx) => {
      await shareMediaReferenceLock(tx);
      const publishedSections = await tx.section.findMany({
        where: { key: { in: [...sectionKeys] }, status: Status.PUBLISHED },
      });
      const publishedByKey = new Map(publishedSections.map((section) => [section.key, section]));

      let count = 0;

      for (const key of sectionKeys) {
        // Same as publishing: a section with nothing published yet reverts to the
        // defaults the site ships with.
        const published = publishedByKey.get(key);
        const data = toSectionInputJson(published ? published.data : await sectionDefaults(key));

        await tx.section.upsert({
          where: { key_status: { key, status: Status.DRAFT } },
          create: { key, status: Status.DRAFT, data, updatedBy: user.id },
          update: { data, updatedBy: user.id },
        });
        count += 1;
      }

      await tx.activity.create({
        data: {
          kind: "revert",
          section: "all",
          message: "Drafts reverted to the last published site",
        },
      });
      return count;
    });

    revalidatePublishedContent();
    return { ok: true, revertedSections };
  } catch {
    return { ok: false, error: "Could not revert drafts. Please try again." };
  }
}
