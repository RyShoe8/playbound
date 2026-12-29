import { inPreview } from "@/lib/preview";
import Link from "next/link";
import { withOutboundUtm } from "@/lib/utm";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { SITE_DISCORD_INVITE } from "@/lib/site";
import { ChevronDown } from "@/components/icons";
import { NewWordmark } from "@/components/new/NewWordmark";

const year = new Date().getFullYear();
const mediaShopHref = withOutboundUtm("https://themediashop.co", { campaign: "footer" });

interface FooterLink {
  href: string;
  label: string;
  desktopOnly?: boolean;
}

interface FooterSection {
  title: string;
  links: FooterLink[];
}

// Each page appears once. Privacy and Terms sit in the bottom row.
const footerSections: FooterSection[] = [
  {
    title: "Games",
    links: [
      { href: "/discover", label: "All Games" },
      { href: "/editions", label: "Editions" },
      { href: "/mods", label: "Mods" },
      { href: "/collections", label: "Collections" },
      { href: "/deals", label: "Game Deals" },
      ...(!inPreview("navigation") ? [{ href: "/gear", label: "Gear" }] : []),
    ],
  },
  {
    title: "Play Together",
    links: [
      { href: "/multiplayer", label: "Multiplayer" },
      { href: "/multiplayer?startParty=1", label: "Start a Party" },
      { href: "/events", label: "Events" },
      { href: "/hosting", label: "Server Hosting" },
      ...(multiPassPublic ? [{ href: "/multi-pass", label: "Multi Pass" }] : []),
    ],
  },
  {
    title: "PlayBound Tech",
    links: [
      { href: "/launcher", label: "Launcher", desktopOnly: true },
      { href: "/connect", label: "Connect" },
      { href: "/pulse", label: "Pulse" },
      { href: "/controls", label: "Controls" },
      { href: "/open-platform", label: "How It Works" },
    ],
  },
  {
    title: "Read",
    links: [
      { href: "/guides", label: "Guides" },
      { href: "/compare", label: "Comparisons" },
      { href: "/alternatives", label: "Alternatives" },
      { href: "/blog", label: "Blog" },
      { href: "/weekly", label: "Weekly" },
    ],
  },
  {
    title: "Developers",
    links: [
      { href: "/developers", label: "Browse Developers" },
      { href: "/developer", label: "Developer Portal" },
      { href: "/submit-game", label: "Submit a Game" },
      { href: "/submit-mod", label: "Submit a Mod" },
      { href: "/submit-edition", label: "Submit an Edition" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/standards", label: "Our Standard" },
      { href: "/feedback", label: "Feedback" },
      { href: SITE_DISCORD_INVITE, label: "Discord" },
    ],
  },
];

const legalLinks: FooterLink[] = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/artwork-credits", label: "Artwork credits" },
];

const linkClass = "block py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground";

function FooterAnchor({ href, label }: FooterLink) {
  return href.startsWith("http") ? (
    <a href={href} target="_blank" rel="noreferrer" className={linkClass}>{label}</a>
  ) : (
    <Link href={href} className={linkClass}>{label}</Link>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-border bg-background/80 px-4 py-6 sm:px-6 md:py-10 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <NewWordmark className="new-footer-wordmark" />

        {/* Phones get one short row per group; tapping a row opens its links. */}
        <nav aria-label="Footer" className="mt-4 divide-y divide-border/60 border-y border-border/60 md:hidden">
          {footerSections.map((section) => (
            <details key={section.title} name="footer" className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold text-foreground/80 [&::-webkit-details-marker]:hidden">
                {section.title}
                <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
              </summary>
              <ul className="grid grid-cols-2 gap-x-6 pb-3">
                {section.links.filter((link) => !link.desktopOnly).map((link) => (
                  <li key={link.href}><FooterAnchor {...link} /></li>
                ))}
              </ul>
            </details>
          ))}
        </nav>

        <nav aria-label="Footer" className="mt-8 hidden gap-x-6 gap-y-8 md:grid md:grid-cols-3 xl:grid-cols-6">
          {footerSections.map((section) => (
            <div key={section.title}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-foreground/70">
                {section.title}
              </h3>
              <ul>
                {section.links.map((link) => (
                  <li key={link.href} className={link.desktopOnly ? "hidden lg:block" : undefined}>
                    <FooterAnchor {...link} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="mt-4 md:mt-10 md:border-t md:border-border/60 md:pt-6">
          <p className="mb-2 text-sm text-muted-foreground">
            PlayBound earns a commission when you buy games or hardware through our affiliate links at participating stores.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="text-xs text-muted-foreground">
              © {year}{" "}
              <a
                href={mediaShopHref}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-foreground/80 transition-colors hover:text-primary"
              >
                The Media Shop
              </a>
              . All rights reserved.
            </p>
            <ul className="flex flex-wrap gap-x-6 gap-y-1">
              {legalLinks.map((link) => <li key={link.href}><FooterAnchor {...link} /></li>)}
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
