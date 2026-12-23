import Link from "next/link";
import { whatsAppHref } from "@/lib/contact-links";
import { defaultSiteSettings } from "@/schemas/settings-defaults";
import type { Contact, Settings } from "@/schemas";

type FooterProps = Readonly<{
  contact: Contact | null;
  settings: Settings;
}>;

type SocialName = "linkedin" | "instagram" | "youtube" | "whatsapp";

const SOCIAL_ICONS: Record<SocialName, string> = {
  linkedin:
    "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z",
  instagram:
    "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.058-1.28.072-1.689.072-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z",
  youtube:
    "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
  whatsapp:
    "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.88 11.88 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413",
};

function SocialLink({
  href,
  name,
  label,
}: Readonly<{ href: string | null; name: SocialName; label: string }>) {
  if (!href) return null;

  return (
    <a
      className="public-footer__social"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
        <path d={SOCIAL_ICONS[name]} />
      </svg>
    </a>
  );
}

export function Footer({ contact, settings }: FooterProps) {
  const year = new Date().getFullYear();
  const site = settings.site ?? defaultSiteSettings;
  const brand = site.brand ?? defaultSiteSettings.brand;
  const footer = site.footer ?? defaultSiteSettings.footer;
  // The Drawing Room link and the contact heading reuse the navbar's own words.
  const navigation = site.navigation ?? defaultSiteSettings.navigation;

  return (
    <footer className="public-footer">
      <div className="wrap public-footer__grid">
        <div className="public-footer__brand">
          <span className="public-footer__label">{footer.eyebrow}</span>
          <Link className="brand" href="/" aria-label={brand.homeLabel}>
            <span className="brand__name">{brand.name}</span>
            <span className="brand__suffix">{brand.suffix}</span>
          </Link>
          {contact ? <p>{contact.footerTagline}</p> : null}
          {contact?.availableForFreelance ? (
            <span className="footer-status">
              <span className="footer-status__blip" aria-hidden="true" />
              {contact.footerStatus}
            </span>
          ) : null}
        </div>

        <div className="public-footer__craft">
          <h2 className="public-footer__label">{footer.craftEyebrow}</h2>
          <p className="public-footer__craft-lead">{footer.craftHeading}</p>
          <p className="public-footer__craft-note">{footer.craftDescription}</p>
          <ul className="public-footer__skills" aria-label="Editing skills">
            {footer.skills.map((skill) => (
              <li key={skill.id} className="public-footer__skill">
                <i aria-hidden="true">{skill.number}</i>
                {skill.label}
              </li>
            ))}
          </ul>
        </div>

        <nav className="public-footer__column" aria-label={footer.exploreHeading}>
          <h2 className="public-footer__label">{footer.exploreHeading}</h2>
          <ul className="public-footer__links">
            <li>
              <Link href="/#work">{footer.selectedWorkLabel}</Link>
            </li>
            <li>
              <Link href="/#experience">{footer.experienceLabel}</Link>
            </li>
            <li>
              <Link href="/room">{navigation.drawingRoomLabel}</Link>
            </li>
          </ul>
        </nav>

        {contact ? (
          <div className="public-footer__column">
            <h2 className="public-footer__label">{navigation.contactLabel}</h2>
            <a className="public-footer__email" href={`mailto:${contact.email}`}>
              {contact.email}
            </a>
            <span className="public-footer__location">{contact.location}</span>
            <div className="public-footer__socials" aria-label="Social links">
              <SocialLink href={contact.socials.linkedin} name="linkedin" label="LinkedIn" />
              <SocialLink href={contact.socials.instagram} name="instagram" label="Instagram" />
              <SocialLink href={contact.socials.youtube} name="youtube" label="YouTube" />
              <SocialLink
                href={whatsAppHref(contact.socials.whatsapp)}
                name="whatsapp"
                label="WhatsApp"
              />
            </div>
          </div>
        ) : null}
      </div>

      <div className="wrap public-footer__bottom">
        <span>
          {footer.copyrightPrefix} {year} {site.ownerName ?? defaultSiteSettings.ownerName}
        </span>
        <span>{footer.closingLine}</span>
        {/* No noreferrer: Lyptron's analytics should see visits that come from here. */}
        <a
          className="public-footer__credit"
          href="https://lyptron.com"
          target="_blank"
          rel="noopener"
        >
          Website by Lyptron
        </a>
        {/* Phone layout only, where the page is long enough to want the way back. */}
        <a className="public-footer__top" href="#top">
          Back to top <span aria-hidden="true">↑</span>
        </a>
      </div>
    </footer>
  );
}
