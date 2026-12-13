"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { Download, Layers, Home, Gamepad2, Puzzle, Swords, CalendarDays, Users, LibraryBig, BadgePercent, MessageSquare, Server, Code, Shield, Search, Menu } from "lucide-react";
import { canViewAdmin } from "@/lib/adminAccess";
import { NotificationBell } from "@/components/shell/NotificationBell";
import { SignOutButton } from "@/components/SignOutButton";
import { DiscoveryModeToggle } from "@/components/DiscoveryModeToggle";
import { GameCompatibilityToggle } from "@/components/GameCompatibilityToggle";
import { openDiscordInvite } from "@/lib/openPlayboundDeepLink";
import { SITE_DISCORD_INVITE } from "@/lib/site";
import { NewWordmark } from "./NewWordmark";
const links = [["/", "Home", Home], ["/discover", "Games", Gamepad2], ["/mods", "Mods", Puzzle], ["/multiplayer", "Multiplayer", Swords], ["/events", "Events", CalendarDays], ["/friends", "Friends", Users], ["/library", "Library", LibraryBig], ["/deals", "Game deals", BadgePercent], ["/feedback", "Feedback", MessageSquare]] as const;
export function NewSiteShell() {
 const pathname = usePathname();
 const owned = useSearchParams().get("view") === "owned";
 const {data:session}=useSession();
 const name=session?.user?.username || session?.user?.name || "Your account";
 const initials=name.split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
 const gamesOpen = pathname === "/discover" || pathname === "/editions" || pathname.startsWith("/games/");
 const nav=(href:string,label:string,Icon:typeof Home,active = href==="/"?pathname==="/":pathname.startsWith(href))=><Link key={href} href={href} aria-current={active?"page":undefined}><Icon size={17}/><span>{label}</span></Link>;
 const mainLinks = links.map(([href,label,Icon]) => {
   if (href === "/discover") return <div key={href}>{nav(href,label,Icon)}{gamesOpen && <div className="pl-6">{nav("/editions","Editions",Layers)}</div>}</div>;
   if (href === "/library" && pathname === href) return <div key={href}>{nav(href,label,Icon,false)}
     <div className="pl-6">{nav("/library","Installed",Download,!owned)}{nav("/library?view=owned","Owned",LibraryBig,owned)}</div>
   </div>;
   return nav(href,label,Icon);
 });
 return <div className="new-site-shell">
 <aside className="new-sidebar">
 <NewWordmark />
 <nav aria-label="Main navigation">{mainLinks}</nav>
 <p className="new-nav-label">Your workspace</p><nav aria-label="Workspace">{nav("/hosting/servers","My servers",Server)}{nav("/developer","Developer tools",Code)}{canViewAdmin(session?.user?.role)&&nav("/admin","Administration",Shield)}</nav>
 <details className="new-sidebar-preferences"><summary>Discovery & compatibility</summary><DiscoveryModeToggle variant="sidebar"/><GameCompatibilityToggle variant="sidebar"/></details>
 <button className="new-discord" onClick={()=>openDiscordInvite(SITE_DISCORD_INVITE)}>Join Discord ↗</button>
 <div className="new-account">{session?.user?<><Link href="/profile" className="new-account-profile"><span className="new-avatar">{initials}</span><span>{name}<small>Profile & PC</small></span></Link><details><summary aria-label="Account menu">•••</summary><div><Link href="/profile">Account settings</Link><SignOutButton/></div></details></>:<><Link href="/signup" className="new-button primary new-signup">Create a free account</Link><Link href="/login?callbackUrl=/">Sign in to PlayBound →</Link></>}</div>
 </aside>
 <header className="new-topbar">
 <details key={pathname + (owned ? "-owned" : "")} className="new-mobile-menu">
 <summary aria-label="Open navigation menu"><Menu size={22}/></summary>
 <div className="new-mobile-menu-panel">
 <NewWordmark />
 <nav aria-label="Mobile navigation">{mainLinks}{nav("/hosting/servers","My servers",Server)}{nav("/developer","Developer tools",Code)}{canViewAdmin(session?.user?.role)&&nav("/admin","Administration",Shield)}</nav>
 {session?.user?<><Link href="/profile">Account settings</Link><SignOutButton/></>:<><Link href="/login?callbackUrl=/">Sign in</Link><Link href="/signup">Create a free account</Link></>}
 </div>
 </details>
 {/* /search has its own box that keeps the filters; two boxes, one empty, was confusing. */}
 {pathname!=="/search"&&<form action="/search" role="search"><Search size={17}/><input name="q" type="search" aria-label="Search games and developers" placeholder="Find your next game"/></form>}<div>{session?.user?<><NotificationBell/><Link href="/profile" className="new-avatar" aria-label="Your profile">{initials}</Link></>:<><Link href="/login?callbackUrl=/">Sign in</Link><Link href="/signup" className="new-button primary new-signup">Sign up</Link></>}</div></header>
 </div>;
}
