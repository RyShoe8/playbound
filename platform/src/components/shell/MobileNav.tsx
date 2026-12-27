"use client";

import { inPreview } from "@/lib/preview";
import { UserRound } from "@/components/icons";
import { AccountAvatar } from "./AccountAvatar";
import { phoneLinks, phoneDestination } from "./previewLinks";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { canViewAdmin } from "@/lib/adminAccess";
import { NavIcon } from "@/components/shell/NavIcon";
import type { NavIconName } from "@/components/shell/navIcons";
import { cn } from "@/lib/utils";

const items: { href: string; label: string; icon?: NavIconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/discover", label: "Games", icon: "games" },
  { href: "/mods", label: "Mods", icon: "mods" },
  { href: "/multiplayer", label: "Multiplayer", icon: "multiplayer" },
  { href: "/library", label: "Library", icon: "library" },
];

export function MobileNav() {
  const pathname = usePathname().replace(/^\/new(?=\/|$)/, "") || "/";
  const { data: session, status } = useSession();
  const preview = inPreview("navigation");
  const isActive = (href: string) => preview ? phoneDestination(pathname) === href : (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const gamesOpen = pathname === "/discover" || pathname === "/editions" || pathname.startsWith("/games/");
  const owned = useSearchParams().get("view") === "owned";
  const isAdmin = !preview && canViewAdmin(session?.user?.role);

  /*
   * Admin is part of the list rather than a sibling appended after it, so the
   * column count and the items it has to fit can never disagree.
   */
  const navItems: typeof items = preview ? [
    ...phoneLinks.map(([href, label, icon]) => ({ href, label, icon })),
    session?.user ? { href: "/profile", label: "Profile" } : { href: "/login?callbackUrl=/profile", label: "Sign in" },
  ] : isAdmin
    ? [...items, { href: "/admin", label: "Admin", icon: "admin" as const }]
    : items;

  return (
    /*
     * Grid, not flex, because the flex row could be pushed past the viewport.
     *
     * `flex-1` is `flex: 1 1 0%`, but a flex item keeps `min-width: auto` and
     * so refuses to shrink below its own icon-plus-label width. Even short
     * labels can outgrow their columns on a narrow screen — the
     * row only breaks once the text is rendered larger than asked for, which is
     * routine on a phone: Chrome for Android inflates small text via font
     * boosting, and accessibility text settings do the same. Measured on a
     * 360px viewport, the flex row overflows by 40px once the label renders at
     * 20px, and nothing clipped it, so the document scrolled sideways.
     *
     * Tailwind's grid-cols-* are `repeat(N, minmax(0, 1fr))`, and that 0 floor
     * is what fixes it — columns divide the width they are given instead of
     * demanding what their contents want. Both class names are written out in
     * full because Tailwind only sees literal strings. `overflow-hidden` makes
     * it structural: whatever happens to the text, this bar cannot widen the
     * page.
     */
    <nav aria-label="Primary" data-mobile-rail={preview || undefined}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 grid w-full max-w-[100vw] overflow-hidden border-t border-border bg-sidebar/95 backdrop-blur-md lg:hidden",
        isAdmin ? "grid-cols-6" : "grid-cols-5"
      )}
    >
      {navItems.map(({ href, label, icon }) => preview && !icon && status === "loading" ? (
        <div key="account-loading" aria-hidden="true" />
      ) : (
        <div key={href} className="min-w-0">
        <Link
          key={href}
          href={href}
          aria-current={isActive(href) ? "page" : undefined}
          className={cn(
            "flex min-w-0 flex-col items-center gap-0.5 px-0.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-xs font-semibold",
            isActive(href) ? "text-primary" : "text-muted-foreground"
          )}
        >
          {icon ? <NavIcon name={icon} size={20} className="size-5 shrink-0" />
            : session?.user ? <span aria-hidden className="flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-[10px] font-bold"><AccountAvatar user={session.user} /></span>
            : <UserRound aria-hidden size={20} className="size-5 shrink-0" />}
          {/* Ellipsis rather than overflow if a label still outgrows its column. */}
          <span className="max-w-full truncate">{label}</span>
        </Link>
        {!preview && href === "/discover" && gamesOpen && <Link href="/editions" aria-current={pathname === "/editions" ? "page" : undefined} className="block pb-2 text-center text-xs font-semibold text-primary">Editions</Link>}
        {!preview && href === "/library" && pathname === href && [["/library", "Installed"], ["/library?view=owned", "Owned"]].map(([url, name]) =>
          <Link key={url} href={url} aria-current={owned === (name === "Owned") ? "page" : undefined} className="block pb-2 text-center text-xs font-semibold text-muted-foreground aria-[current=page]:text-primary">{name}</Link>)}
        </div>
      ))}
    </nav>
  );
}
