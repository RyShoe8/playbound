"use client";
import { useState } from "react";
import { avatarUrl } from "@/lib/avatarUrl";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { MultiPassBadge } from "@/components/MultiPassBadge";
import { inPreview } from "@/lib/preview";
import { primaryLinks } from "../shell/previewLinks";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, Search } from "@/components/icons";
import { NavIcon } from "@/components/shell/NavIcon";
import type { NavIconName } from "@/components/shell/navIcons";
import { canViewAdmin } from "@/lib/adminAccess";
import { NotificationBell } from "@/components/shell/NotificationBell";
import { SignOutButton } from "@/components/SignOutButton";
import { DiscoveryModeToggle } from "@/components/DiscoveryModeToggle";
import { GameCompatibilityToggle } from "@/components/GameCompatibilityToggle";
import { openDiscordInvite } from "@/lib/openPlayboundDeepLink";
import { SITE_DISCORD_INVITE } from "@/lib/site";
import { NewWordmark } from "./NewWordmark";
const links = [["/", "Home", "home"], ["/discover", "Games", "games"], ["/mods", "Mods", "mods"], ["/multiplayer", "Multiplayer", "multiplayer"], ["/events", "Events", "events"], ["/library", "Library", "library"], ["/deals", "Game deals", "deals"]] as const;
function CatalogScope() {
  return <section className="pb-scope" aria-label="Catalog preferences">
    <DiscoveryModeToggle />
    <GameCompatibilityToggle />
  </section>;
}
export function NewSiteShell() {
 const router = useRouter();
 const pathname = usePathname();
 const searchParams=useSearchParams();
 const scope=searchParams.get("view");
 const section=searchParams.get("section");
 const owned=scope==="owned";
 const {data:session}=useSession();
 const name=session?.user?.username || session?.user?.name || "Your account";
 const initials=name.split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
 const picture = session?.user && avatarUrl(session.user.image, session.user.id);
 const [missingPicture, setMissingPicture] = useState<string | null>(null);
 // eslint-disable-next-line @next/next/no-img-element
 const avatar = picture && picture !== missingPicture ? <img src={picture} onError={() => setMissingPicture(picture)} className="size-full rounded-full object-cover" alt={`Profile picture of ${name}`} /> : initials;
 const gamesOpen = pathname === "/discover" || pathname === "/editions" || pathname.startsWith("/games/");
 const nav=(href:string,label:string,icon:NavIconName,active = href==="/"?pathname==="/":pathname.startsWith(href))=><Link key={href} href={href} aria-current={active?"page":undefined}><NavIcon name={icon} size={21}/><span>{label}</span></Link>;
 const preview = inPreview("navigation");
 const extra = preview && nav("/devices","Devices","devices",pathname==="/devices" || (pathname==="/profile" && section==="devices"));
 const feedback = nav("/feedback","Feedback","feedback");
 const mainLinks = (preview ? primaryLinks : links).map(([href,label,icon]) => {
   if (href === "/discover") return <div key={href}>{nav(href,label,icon)}{(gamesOpen || preview) && <div className="pl-6">{nav("/editions","Editions","editions")}{preview && <>{nav("/mods","Mods","mods")}{nav("/deals","Game deals","deals")}</>}</div>}</div>;
   if (href === "/library" && pathname === href) return <div key={href}>{nav(href,label,icon,false)}
     <div className="pl-6">{nav("/library","Installed","installed",!owned&&scope!=="favorites"&&scope!=="collections")}{nav("/library?view=owned","Owned","owned",owned)}{nav("/library?view=favorites","Favorites","favorites",scope==="favorites")}</div>
   </div>;
   if (href === "/multiplayer") return nav(href,label,icon,pathname === "/friends" || pathname.startsWith("/multiplayer"));
   return nav(href,label,icon);
 });
 return <div className="new-site-shell">
 <aside className="new-sidebar">
 <NewWordmark />
 <nav aria-label="Main navigation">{mainLinks}</nav>
 <p className="new-nav-label">Your workspace</p><nav aria-label="Workspace">{extra}{multiPassPublic && nav("/multi-pass","Multi Pass","multiPass")}{nav("/hosting/servers","My servers","servers")}{nav("/developer","Developer tools","developer")}{canViewAdmin(session?.user?.role)&&nav("/admin","Administration","admin")}</nav>
 <button className="new-discord" onClick={()=>openDiscordInvite(SITE_DISCORD_INVITE)}><NavIcon name="discord" size={20}/>Join Discord ↗</button>
 <nav aria-label="Support" className="new-support">{feedback}</nav>
 <div className="new-account">{session?.user?<><Link href="/profile" className="new-account-profile"><span className="new-avatar">{avatar}</span><span>{name}<MultiPassBadge name={session.user.username}/><small>My profile</small></span></Link><details><summary aria-label="Account menu">•••</summary><div><Link href="/profile?section=profile">Account settings</Link><SignOutButton/></div></details></>:<><Link href="/signup" className="new-button primary new-signup">Create a free account</Link><Link href="/login?callbackUrl=/">Sign in to PlayBound →</Link></>}</div>
 </aside>
 <header className="new-topbar">
 <details key={pathname + (scope||"")} className="new-mobile-menu">
 <summary aria-label="Open navigation menu"><NavIcon name="menu" size={22}/></summary>
 <div className="new-mobile-menu-panel">
 <NewWordmark />
 <nav aria-label="Mobile navigation">{mainLinks}{extra}{multiPassPublic && nav("/multi-pass","Multi Pass","multiPass")}{nav("/hosting/servers","My servers","servers")}{nav("/developer","Developer tools","developer")}{canViewAdmin(session?.user?.role)&&nav("/admin","Administration","admin")}{feedback}</nav>
 <button type="button" onClick={()=>openDiscordInvite(SITE_DISCORD_INVITE)}><NavIcon name="discord" size={20}/>Join Discord ↗</button>
 {session?.user?<><Link href="/profile">My profile</Link><Link href="/profile?section=profile">Account settings</Link><SignOutButton/></>:<><Link href="/login?callbackUrl=/">Sign in</Link><Link href="/signup">Create a free account</Link></>}
 </div>
 </details>
 <button type="button" aria-label="Go back" className="pb-global-back" title="Back" onClick={() => {
   if (window.history.length > 1) router.back();
   else router.push(pathname === "/" ? "/discover" : "/");
 }}><ArrowLeft size={19} aria-hidden/></button>
 {/* /search has its own box that keeps the filters; two boxes, one empty, was confusing. */}
 {pathname!=="/search"&&<form action="/search" role="search"><Search size={17}/><input name="q" type="search" aria-label="Search all of PlayBound" placeholder={preview?"Search…":"Search all of PlayBound"}/></form>}<CatalogScope/><div className="pb-top-actions">{session?.user?<><NotificationBell/><Link href="/profile" className="new-avatar" aria-label="Your profile">{avatar}</Link></>:<><Link href="/login?callbackUrl=/">Sign in</Link><Link href="/signup" className="new-button primary new-signup">Sign up</Link></>}</div></header>
 </div>;
}
