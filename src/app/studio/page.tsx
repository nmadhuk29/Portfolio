import Link from "next/link";
import { requireOwnerOrSignIn } from "@/auth";
import { AvailabilityCard } from "@/components/studio/AvailabilityCard";
import { SettingsDangerZone } from "@/components/studio/SettingsDangerZone";
import { ShareImage } from "@/components/studio/ShareImage";
import { Status } from "@/generated/prisma/client";
import { getAbout, getContact, getSettings } from "@/lib/content";
import { shareImageFor } from "@/lib/share-image";
import { type DraftPart, isPartEdited } from "@/lib/draft-diff";
import type { SectionKey } from "@/lib/sections";
import { getPublishChecks, getRecentActivity, getSectionRows, getStorageUsage } from "@/lib/studio";
import { getStudioDraftVersion } from "@/lib/studio-drafts";
import { foldRepeats, siteDetails, studioHref, studioTabs } from "@/lib/studio-nav";

function getRelativeTime(date: Date) {
  const minutes = Math.floor(Math.max(0, Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

function formatStorage(bytes: number) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
}

function StatusPill({ edited }: Readonly<{ edited: boolean }>) {
  return (
    <span className={`studio-settings__pill${edited ? " is-edited" : ""}`}>
      {edited ? "Edited" : "Live"}
    </span>
  );
}

export default async function StudioHomePage() {
  await requireOwnerOrSignIn();
  const [log, rows, storage, contact, contactVersion, settings, about, allChecks] =
    await Promise.all([
      getRecentActivity(),
      getSectionRows(),
      getStorageUsage(),
      getContact(Status.DRAFT),
      getStudioDraftVersion("contact"),
      getSettings(Status.DRAFT),
      getAbout(Status.DRAFT),
      getPublishChecks(),
    ]);
  const activity = foldRepeats(log).slice(0, 6);
  // What needs fixing leads the list; what already passes follows it.
  const checks = [...allChecks].sort((a, b) => Number(a.ok) - Number(b.ok));

  const drafts = rows.filter((row) => row.status === Status.DRAFT);
  const isEdited = (section: SectionKey, part?: DraftPart) => isPartEdited(rows, section, part);
  const sections = studioTabs.flatMap((tab) =>
    tab.section
      ? [
          {
            ...tab,
            edited: isEdited(tab.section, tab.part),
            savedAt: drafts.find((draft) => draft.key === tab.section)?.updatedAt,
          },
        ]
      : [],
  );
  const details = siteDetails.map((item) => ({
    ...item,
    edited: isEdited("settings", item.part),
  }));
  const editedCount = [...sections, ...details].filter((item) => item.edited).length;
  const lastPublished = rows
    .filter((row) => row.status === Status.PUBLISHED)
    .reduce<Date | null>(
      (latest, row) => (latest && latest > row.updatedAt ? latest : row.updatedAt),
      null,
    );
  const { title, description, ogImage } = settings.seo;
  const shareImage = shareImageFor(ogImage, about.portrait);

  return (
    <section className="studio-page studio-settings" aria-labelledby="studio-home-title">
      <div className="studio-settings__head">
        <header className="studio-settings__intro">
          <span className="slate">{settings.domain || "Whole site"}</span>
          <h1 id="studio-home-title">Studio</h1>
          <p>
            {editedCount === 0
              ? "Everything here is live."
              : `${editedCount} ${editedCount === 1 ? "part has" : "parts have"} changes waiting for Publish.`}
          </p>
        </header>

        <div className="studio-settings__tiles">
          <AvailabilityCard contact={contact} version={contactVersion} />
          <div className="studio-settings__tile">
            <span>Not live yet</span>
            <strong>{editedCount === 0 ? "Nothing" : `${editedCount} edited`}</strong>
          </div>
          <div className="studio-settings__tile">
            <span>Last published</span>
            <strong>
              {lastPublished ? (
                <time dateTime={lastPublished.toISOString()}>{getRelativeTime(lastPublished)}</time>
              ) : (
                "Never"
              )}
            </strong>
          </div>
          <div className="studio-settings__tile">
            <span>{`Storage · ${storage.files} ${storage.files === 1 ? "file" : "files"}`}</span>
            <strong>{formatStorage(storage.bytes)}</strong>
          </div>
        </div>
      </div>

      <div className="studio-settings__columns">
        <div>
          <section className="studio-settings__card" aria-labelledby="sections-title">
            <h2 id="sections-title">Sections</h2>
            <ol className="studio-settings__sections">
              {sections.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>
                    <span>
                      {item.label}
                      {item.edited && item.savedAt ? (
                        <small>{` · saved ${getRelativeTime(item.savedAt).toLowerCase()}`}</small>
                      ) : null}
                    </span>
                    <StatusPill edited={item.edited} />
                    <b aria-hidden="true">&rsaquo;</b>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div>
          <section className="studio-settings__card" aria-labelledby="checks-title">
            <h2 id="checks-title">Before you publish</h2>
            <ul className="studio-settings__checks">
              {checks.map((check) => (
                <li key={check.label} className={check.ok ? undefined : "needs-fix"}>
                  <i aria-hidden="true" />
                  <span>{check.label}</span>
                  {check.ok ? null : <Link href={studioHref(check.path)}>Fix</Link>}
                </li>
              ))}
            </ul>
          </section>

          <section className="studio-settings__card" aria-labelledby="activity-title">
            <h2 id="activity-title">Recent changes</h2>
            {activity.length > 0 ? (
              <ul className="studio-activity">
                {activity.map((item) => (
                  <li key={item.id}>
                    <span>
                      {item.message}
                      {item.count > 1 ? <small>{` × ${item.count}`}</small> : null}
                    </span>
                    <time dateTime={item.createdAt.toISOString()}>
                      {getRelativeTime(item.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nothing saved yet. Pick a section to start editing.</p>
            )}
          </section>
        </div>

        <div>
          <section className="studio-settings__card" aria-labelledby="site-details-title">
            <h2 id="site-details-title">Site details</h2>
            <ul className="studio-settings__links">
              {details.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>
                    <span>
                      <strong>{item.label}</strong>
                      <small>{item.detail}</small>
                    </span>
                    <StatusPill edited={item.edited} />
                    <b aria-hidden="true">&rsaquo;</b>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="studio-settings__caption">How a shared link looks</p>
            <Link className="studio-settings__share" href={studioHref("/settings?open=seo")}>
              {shareImage ? (
                <ShareImage url={shareImage.url} />
              ) : (
                <span className="studio-settings__share-empty">No share image yet</span>
              )}
              <span>
                <small>{settings.domain}</small>
                <strong>{title || "No page title yet"}</strong>
                <small>{description || "No description yet"}</small>
              </span>
            </Link>
          </section>

          <SettingsDangerZone />
        </div>
      </div>
    </section>
  );
}
