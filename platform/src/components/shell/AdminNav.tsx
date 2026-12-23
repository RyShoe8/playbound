"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GAME_WORKSPACE_TABS } from "@/lib/admin/gameWorkspace";
import {
  AlertTriangle,
  BarChart3,
  Bug,
  Building2,
  CalendarDays,
  Gamepad2,
  Inbox,
  Layers,
  LayoutDashboard,
  Library,
  ListChecks,
  Mail,
  Newspaper,
  MessagesSquare,
  Puzzle,
  Tags,
  Users,
  Mouse,
  Cpu,
  Gift,
  Activity,
  DownloadCloud,
  Plug,
  Server,
  ShieldCheck,
  ShoppingBag,
  Store,
  MonitorPlay,
  Bot,
  Loader2,
  BadgePercent,
  Megaphone,
  type IconType,
} from "@/components/icons";

export type NavChild = {
  label: string;
  icon: IconType;
  href: string;
  match: (pathname: string) => boolean;
};

export type NavItem = {
  href: string;
  label: string;
  icon: IconType;
  exact?: boolean;
  /**
   * Route prefixes that belong to this item's section, when its children live
   * outside its own path — Versions is under Ops, Feedback is under Users.
   */
  family?: string[];
};

/**
 * Six sections. Everything about one game lives in its workspace under
 * Catalog; everything waiting on a person lives in Inbox.
 */
export const links: NavItem[] = [
  {
    href: "/admin/inbox",
    label: "Inbox",
    icon: Inbox,
    family: ["/admin/inbox", "/admin/bugs", "/admin/version-issues", "/admin/submissions", "/admin/feedback", "/admin/editorial-reviews"],
  },
  {
    href: "/admin/games",
    label: "Catalog",
    icon: Gamepad2,
    family: ["/admin/games", "/admin/catalog-evidence", "/admin/mods", "/admin/collections", "/admin/developers", "/admin/control-profiles", "/admin/device-profiles"],
  },
  {
    href: "/admin/connect/parties",
    label: "Play",
    icon: Plug,
    family: ["/admin/multi-pass", "/admin/connect", "/admin/game-servers", "/admin/hosting", "/admin/events"],
  },
  {
    href: "/admin/blog",
    label: "Content",
    icon: Newspaper,
    family: ["/admin/blog", "/admin/weekly", "/admin/community", "/admin/pb-games", "/admin/mixtape"],
  },
  {
    href: "/admin/ecommerce",
    label: "Commerce",
    icon: ShoppingBag,
    family: ["/admin/ecommerce", "/admin/free-offers", "/admin/store-discounts", "/admin/gear", "/admin/hardware"],
  },
  {
    href: "/admin",
    label: "Ops",
    icon: Activity,
    exact: true,
    family: ["/admin", "/admin/analytics", "/admin/ops", "/admin/users", "/admin/access-audit", "/admin/download-mirrors", "/admin/cloud-save-storage"],
  },
];

function linkActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function gameSlugFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/admin\/games\/([^/]+)/);
  const slug = match?.[1] ?? null;
  if (slug === "new" || slug === "add" || slug === "mods" || slug === "editions" || slug === "mod-classifications" || slug === "integrations" || slug === "discord" || slug === "inbox") {
    return null;
  }
  return slug;
}

const TAB_ICONS: Record<(typeof GAME_WORKSPACE_TABS)[number]["key"], IconType> = {
  status: ListChecks,
  details: Gamepad2,
  editorial: Newspaper,
  install: DownloadCloud,
  multiplayer: Plug,
  editions: Library,
  mods: Puzzle,
};

/** Section-wide entries — the same wherever you are inside Games. */
const GLOBAL_GAME_CHILDREN: NavChild[] = [
  { label: "Catalog evidence", icon: ListChecks, href: "/admin/catalog-evidence", match: (p) => p.startsWith("/admin/catalog-evidence") },
  {
    label: "Add Games",
    icon: DownloadCloud,
    href: "/admin/games/add",
    match: (p) => p.startsWith("/admin/games/add"),
  },
  {
    label: "Integration Status",
    icon: ListChecks,
    href: "/admin/games/integrations",
    match: (p) => p.startsWith("/admin/games/integrations"),
  },
  {
    label: "Control Profiles",
    icon: Gamepad2,
    href: "/admin/control-profiles",
    match: (p) => p.startsWith("/admin/control-profiles"),
  },
  {
    label: "Flight Devices",
    icon: Gamepad2,
    href: "/admin/device-profiles",
    match: (p) => p.startsWith("/admin/device-profiles"),
  },
  {
    label: "Developers",
    icon: Building2,
    href: "/admin/developers",
    match: (p) => p.startsWith("/admin/developers"),
  },
  {
    label: "Collections",
    icon: Layers,
    href: "/admin/collections",
    match: (p) => p.startsWith("/admin/collections"),
  },
  {
    label: "Mod Classifications",
    icon: Tags,
    href: "/admin/games/mod-classifications",
    match: (p) => p.startsWith("/admin/games/mod-classifications"),
  },
  {
    label: "Discord",
    icon: Bot,
    href: "/admin/games/discord",
    match: (p) => p.startsWith("/admin/games/discord"),
  },
];

/**
 * Games children, scoped to one game when you are inside one.
 *
 * Mods and Editions exist both globally and per game, so the hrefs change with
 * context while the labels do not — on a game you get that game's mods, off it
 * you get all of them.
 */
function gamesChildren(gameSlug: string | null): NavChild[] {
  if (gameSlug) {
    // The game's workspace: one tab per concern (see lib/admin/gameWorkspace).
    const base = `/admin/games/${gameSlug}`;
    return [
      { label: "All Games", icon: Gamepad2, href: "/admin/games", match: () => false },
      ...GAME_WORKSPACE_TABS.map((tab) => ({
        label: tab.label,
        icon: TAB_ICONS[tab.key],
        href: `${base}/${tab.path}`,
        match: (p: string) => p === `${base}/${tab.path}` || p.startsWith(`${base}/${tab.path}/`),
      })),
    ];
  }
  return [
    {
      label: "Mods",
      icon: Puzzle,
      // /admin/mods redirects here, so both count as being on Mods.
      href: "/admin/games/mods",
      match: (p) => p.startsWith("/admin/games/mods") || p.startsWith("/admin/mods"),
    },
    {
      label: "Editions",
      icon: Library,
      href: "/admin/games/editions",
      match: (p) => p.startsWith("/admin/games/editions"),
    },
    ...GLOBAL_GAME_CHILDREN,
  ];
}

const starts = (root: string) => (p: string) => p === root || p.startsWith(`${root}/`);

const INBOX_CHILDREN: NavChild[] = [
  { label: "Overview", icon: Inbox, href: "/admin/inbox", match: (p) => p === "/admin/inbox" },
  { label: "Bugs", icon: Bug, href: "/admin/bugs", match: starts("/admin/bugs") },
  { label: "Versions", icon: AlertTriangle, href: "/admin/version-issues", match: starts("/admin/version-issues") },
  { label: "Submissions", icon: Inbox, href: "/admin/submissions", match: starts("/admin/submissions") },
  { label: "Feedback", icon: Megaphone, href: "/admin/feedback", match: starts("/admin/feedback") },
  { label: "Editorial Reviews", icon: Newspaper, href: "/admin/editorial-reviews", match: starts("/admin/editorial-reviews") },
];

const PLAY_CHILDREN: NavChild[] = [
  { label: "Parties", icon: Users, href: "/admin/connect/parties", match: starts("/admin/connect/parties") },
  {
    label: "Game Servers",
    icon: Server,
    href: "/admin/connect/game-servers",
    match: (p) => starts("/admin/connect/game-servers")(p) || starts("/admin/game-servers")(p),
  },
  { label: "Multi Pass", icon: Server, href: "/admin/multi-pass", match: starts("/admin/multi-pass") },
  { label: "Hosting", icon: Server, href: "/admin/hosting", match: starts("/admin/hosting") },
  { label: "Streaming", icon: MonitorPlay, href: "/admin/connect/streaming", match: starts("/admin/connect/streaming") },
  { label: "Events", icon: CalendarDays, href: "/admin/events", match: starts("/admin/events") },
];

const CONTENT_CHILDREN: NavChild[] = [
  { label: "Blog", icon: Newspaper, href: "/admin/blog", match: starts("/admin/blog") },
  { label: "Weekly", icon: Mail, href: "/admin/weekly", match: starts("/admin/weekly") },
  { label: "Community", icon: MessagesSquare, href: "/admin/community", match: starts("/admin/community") },
  { label: "PB Games", icon: Gamepad2, href: "/admin/pb-games", match: (p) => p === "/admin/pb-games" },
  {
    label: "HyperDisc",
    icon: Gamepad2,
    href: "/admin/pb-games/hyperdisc",
    match: (p) => starts("/admin/pb-games/hyperdisc")(p) || starts("/admin/mixtape")(p),
  },
];

const COMMERCE_CHILDREN: NavChild[] = [
  { label: "Overview", icon: ShoppingBag, href: "/admin/ecommerce", match: (p) => p === "/admin/ecommerce" },
  { label: "Stores", icon: Store, href: "/admin/ecommerce/stores", match: starts("/admin/ecommerce/stores") },
  {
    label: "Free Offers",
    icon: Gift,
    href: "/admin/free-offers",
    match: (p) => starts("/admin/free-offers")(p) || starts("/admin/ecommerce/free-offers")(p),
  },
  { label: "Store Discounts", icon: BadgePercent, href: "/admin/store-discounts", match: starts("/admin/store-discounts") },
  { label: "Gear", icon: Mouse, href: "/admin/gear", match: starts("/admin/gear") },
  { label: "Hardware", icon: Cpu, href: "/admin/hardware", match: starts("/admin/hardware") },
];

const OPS_CHILDREN: NavChild[] = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/admin", match: (p) => p === "/admin" },
  { label: "Analytics", icon: BarChart3, href: "/admin/analytics", match: starts("/admin/analytics") },
  { label: "Ops Console", icon: Activity, href: "/admin/ops", match: starts("/admin/ops") },
  { label: "Users", icon: Users, href: "/admin/users", match: starts("/admin/users") },
  { label: "Access Audit", icon: ShieldCheck, href: "/admin/access-audit", match: starts("/admin/access-audit") },
  { label: "Download Mirrors", icon: DownloadCloud, href: "/admin/download-mirrors", match: starts("/admin/download-mirrors") },
  { label: "Cloud Saves", icon: DownloadCloud, href: "/admin/cloud-save-storage", match: starts("/admin/cloud-save-storage") },
];

export function childrenFor(item: NavItem, gameSlug: string | null): NavChild[] {
  switch (item.label) {
    case "Inbox": return INBOX_CHILDREN;
    case "Catalog": return gamesChildren(gameSlug);
    case "Play": return PLAY_CHILDREN;
    case "Content": return CONTENT_CHILDREN;
    case "Commerce": return COMMERCE_CHILDREN;
    case "Ops": return OPS_CHILDREN;
    default: return [];
  }
}

/** True when this route belongs to the item's section, children included. */
export function inSection(pathname: string, item: NavItem): boolean {
  const roots = item.family ?? [item.href];
  // "/admin" prefixes every route, so it only ever matches itself.
  return roots.some((root) => linkActive(pathname, root, root === "/admin" || (item.exact && root === item.href)));
}

/**
 * The section owning this route, if it has a subnav.
 *
 * First match wins: sections never overlap, and resolving one owner is what
 * lets the second row show a single section's children rather than every
 * section's at once.
 */
export function activeSection(pathname: string, gameSlug: string | null) {
  for (const item of links) {
    const children = childrenFor(item, gameSlug);
    if (children.length > 0 && inSection(pathname, item)) {
      return { item, children };
    }
  }
  return null;
}

function NavPill({
  href,
  label,
  icon: Icon,
  active,
  pending,
  onClick,
  sub,
}: {
  href: string;
  label: string;
  icon: IconType;
  active: boolean;
  pending?: boolean;
  onClick?: () => void;
  sub?: boolean;
}) {
  const base = sub
    ? "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold transition-colors"
    : "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors";
  const tone = active
    ? sub
      ? "bg-secondary text-foreground"
      : "bg-primary text-primary-foreground"
    : pending
      ? "bg-secondary/80 text-foreground"
      : "text-muted-foreground hover:bg-secondary hover:text-foreground";
  return (
    // Every admin destination is dynamic and many run live Mongo/analytics
    // queries. Prefetching the entire visible nav fans those expensive routes
    // out on every admin page load and can exhaust the small database pool.
    <Link href={href} prefetch={false} onClick={onClick} className={`${base} ${tone}`}>
      {pending ? (
        <Loader2 className={`animate-spin ${sub ? "size-3" : "size-3.5"}`} />
      ) : (
        <Icon className={sub ? "size-3" : "size-3.5"} />
      )}
      {label}
    </Link>
  );
}

export function AdminNav() {
  const pathname = usePathname().replace(/^\/new(?=\/|$)/, "") || "/";
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null);
  const pendingHref = pending?.from === pathname ? pending.href : null;

  const gameSlug = gameSlugFromPath(pathname);
  const section = activeSection(pathname, gameSlug);

  return (
    <nav className="border-b border-border bg-card/40">
      <div className="flex gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0 self-center rounded-md px-3 py-2 text-sm font-semibold text-primary hover:bg-secondary">← PlayBound</Link>
        {links.map((item) => (
          <NavPill
            key={item.href + item.label}
            href={item.href}
            label={item.label}
            icon={item.icon}
            // The section stays lit while you are anywhere inside it; the row
            // below says which page.
            active={inSection(pathname, item)}
            pending={pendingHref === item.href && !inSection(pathname, item)}
            onClick={() => {
              if (pathname !== item.href) setPending({ href: item.href, from: pathname });
            }}
          />
        ))}
      </div>

      {/*
        Second row, not more pills on the first. Children of the section you
        are in only, so the top row stays a stable list of sections rather
        than growing and reordering as you navigate.
      */}
      {section && (
        <div className="flex gap-1 overflow-x-auto border-t border-border/60 bg-background/40 px-4 py-1.5 sm:px-6 lg:px-8">
          {section.children.map((child) => (
            <NavPill
              key={`${section.item.href}-${child.label}`}
              href={child.href}
              label={child.label}
              icon={child.icon}
              active={child.match(pathname)}
              pending={pendingHref === child.href && !child.match(pathname)}
              onClick={() => {
                  if (pathname !== child.href) setPending({ href: child.href, from: pathname });
              }}
              sub
            />
          ))}
        </div>
      )}
      {(pathname === "/admin/pb-games/hyperdisc" || pathname.startsWith("/admin/pb-games/hyperdisc/")) && (
        <div className="flex gap-1 overflow-x-auto border-t border-border/60 bg-background/40 px-4 py-1.5 sm:px-6 lg:px-8">
          <NavPill href="/admin/pb-games/hyperdisc/mixtapes" label="Mixtapes" icon={Library}
            active={linkActive(pathname, "/admin/pb-games/hyperdisc/mixtapes")}
            pending={pendingHref === "/admin/pb-games/hyperdisc/mixtapes" && !linkActive(pathname, "/admin/pb-games/hyperdisc/mixtapes")}
            onClick={() => { if (pathname !== "/admin/pb-games/hyperdisc/mixtapes") setPending({ href: "/admin/pb-games/hyperdisc/mixtapes", from: pathname }); }} sub />
        </div>
      )}
    </nav>
  );
}
