"use client";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { MultiPassMark,MultiPassBadge } from "@/components/MultiPassBadge";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { Search } from "lucide-react";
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
const links = [["/", "Home", "home"], ["/discover", "Games", "games"], ["/mods", "Mods", "mods"], ["/multiplayer", "Multiplayer", "multiplayer"], ["/events", "Events", "events"], ["/friends", "Friends", "friends"], ["/library", "Library", "library"], ["/deals", "Game deals", "deals"], ["/feedback", "Feedback", "feedback"]] as const;
export function NewSiteShell() {
 const pathname = usePathname();
 const scope=useSearchParams().get("view");
 const owned=scope==="owned";
 const {data:session}=useSession();
 const name=session?.user?.username || session?.user?.name || "Your account";
 const initials=name.split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
 const gamesOpen = pathname === "/discover" || pathname === "/editions" || pathname.startsWith("/games/");
 const nav=(href:string,label:string,icon:NavIconName,active = href==="/"?pathname==="/":pathname.startsWith(href))=><Link key={href} href={href} aria-current={active?"page":undefined}><NavIcon name={icon} size={21}/><span>{label}</span></Link>;
 const mainLinks = links.map(([href,label,icon]) => {
   if (href === "/discover") return <div key={href}>{nav(href,label,icon)}{gamesOpen && <div className="pl-6">{nav("/editions","Editions","editions")}</div>}</div>;
   if (href === "/library" && pathname === href) return <div key={href}>{nav(href,label,icon,false)}
     <div className="pl-6">{nav("/library","Installed","installed",!owned&&scope!=="favorites"&&scope!=="collections")}{nav("/library?view=owned","Owned","owned",owned)}{nav("/library?view=favorites","Favorites","favorites",scope==="favorites")}</div>
   </div>;
   return nav(href,label,icon);
 });
 return <div className="new-site-shell">
 <aside className="new-sidebar">
 <NewWordmark />
 <nav aria-label="Main navigation">{mainLinks}</nav>
 <p className="new-nav-label">Your workspace</p><nav aria-label="Workspace">{multiPassPublic && <Link href="/multi-pass" aria-current={pathname==="/multi-pass"?"page":undefined}><MultiPassMark/><span>Multi Pass</span></Link>}{nav("/hosting/servers","My servers","servers")}{nav("/developer","Developer tools","developer")}{canViewAdmin(session?.user?.role)&&nav("/admin","Administration","admin")}</nav>
 <details className="new-sidebar-preferences"><summary>Discovery & compatibility</summary><DiscoveryModeToggle variant="sidebar"/><GameCompatibilityToggle variant="sidebar"/></details>
 <button className="new-discord" onClick={()=>openDiscordInvite(SITE_DISCORD_INVITE)}><NavIcon name="discord" size={20}/>Join Discord ↗</button>
 <div className="new-account">{session?.user?<><Link href="/profile" className="new-account-profile"><span className="new-avatar">{initials}</span><span>{name}<MultiPassBadge name={session.user.username}/><small>Profile & PC</small></span></Link><details><summary aria-label="Account menu">•••</summary><div><Link href="/profile">Account settings</Link><SignOutButton/></div></details></>:<><Link href="/signup" className="new-button primary new-signup">Create a free account</Link><Link href="/login?callbackUrl=/">Sign in to PlayBound →</Link></>}</div>
 </aside>
 <header className="new-topbar">
 <details key={pathname + (scope||"")} className="new-mobile-menu">
 <summary aria-label="Open navigation menu"><NavIcon name="menu" size={22}/></summary>
 <div className="new-mobile-menu-panel">
 <NewWordmark />
 <nav aria-label="Mobile navigation">{mainLinks}{multiPassPublic && <Link href="/multi-pass" aria-current={pathname==="/multi-pass"?"page":undefined}><MultiPassMark/><span>Multi Pass</span></Link>}{nav("/hosting/servers","My servers","servers")}{nav("/developer","Developer tools","developer")}{canViewAdmin(session?.user?.role)&&nav("/admin","Administration","admin")}</nav>
 {session?.user?<><Link href="/profile">Account settings</Link><SignOutButton/></>:<><Link href="/login?callbackUrl=/">Sign in</Link><Link href="/signup">Create a free account</Link></>}
 </div>
 </details>
 {/* /search has its own box that keeps the filters; two boxes, one empty, was confusing. */}
 {pathname!=="/search"&&<form action="/search" role="search"><Search size={17}/><input name="q" type="search" aria-label="Search all of PlayBound" placeholder="Search all of PlayBound"/></form>}<div>{session?.user?<><NotificationBell/><Link href="/profile" className="new-avatar" aria-label="Your profile">{initials}</Link></>:<><Link href="/login?callbackUrl=/">Sign in</Link><Link href="/signup" className="new-button primary new-signup">Sign up</Link></>}</div></header>
 </div>;
}
