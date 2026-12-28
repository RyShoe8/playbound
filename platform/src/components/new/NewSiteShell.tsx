"use client";
import { sectionInfo } from "@/components/catalog/CardInfo";
import { AccountAvatar, accountName } from "@/components/shell/AccountAvatar";
import { SiteSearch } from "@/components/shell/SiteSearch";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { MultiPassBadge } from "@/components/MultiPassBadge";
import { inPreview } from "@/lib/preview";
import { primaryLinks } from "../shell/previewLinks";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft } from "@/components/icons";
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
const links = [["/", "Home", "home"], ["/discover", "Games", "games"], ["/mods", "Mods", "mods"], ["/multiplayer", "Multiplayer", "multiplayer"], ["/events", "Events", "events"], ["/library", "Library", "library"], ["/deals", "Game Deals", "deals"]] as const;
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
 const {data:session,status}=useSession();
 const name=accountName(session?.user);
 const avatar=<AccountAvatar user={session?.user}/>;
 const preview = inPreview("navigation");
 const gamePage = pathname.startsWith("/games/");
 const gamesOpen = !gamePage && (preview || pathname === "/discover" || pathname === "/editions");
 const nav=(href:string,label:string,icon:NavIconName,active = href==="/"?pathname==="/":pathname.startsWith(href))=><Link key={href} href={href} data-pb-info={sectionInfo(href.slice(1))} aria-current={active?"page":undefined}><NavIcon name={icon} size={21}/><span>{label}</span></Link>;
 const feedback = nav("/feedback","Feedback","feedback");
 const workspaceLinks = <>{multiPassPublic && nav("/multi-pass","Multi Pass","multiPass")}{nav("/hosting/servers","My Servers","servers")}{preview && nav("/devices","Devices","devices",pathname==="/devices" || (pathname==="/profile" && section==="devices"))}{nav("/developer","Developer Tools","developer")}{canViewAdmin(session?.user?.role)&&nav("/admin","Administration","admin")}</>;
 const mainLinks = (preview ? primaryLinks : links).map(([href,label,icon]) => {
   if (href === "/discover") return <div key={href}>{nav(href,label,icon,gamePage || pathname === href)}{gamesOpen && <div className="pl-6">{nav("/editions","Editions","editions")}{preview && <>{nav("/mods","Mods","mods")}{nav("/deals","Game Deals","deals")}</>}</div>}</div>;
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
 <p className="new-nav-label">Your workspace</p><nav aria-label="Workspace">{workspaceLinks}</nav>
 <button className="new-discord" onClick={()=>openDiscordInvite(SITE_DISCORD_INVITE)}><NavIcon name="discord" size={20}/>Join Discord ↗</button>
 <nav aria-label="Support" className="new-support">{feedback}</nav>
 <div className="new-account">{status==="loading"?null:session?.user?<><Link href="/profile" className="new-account-profile"><span className="new-avatar">{avatar}</span><span>{name}<MultiPassBadge name={session.user.username}/><small>My Profile</small></span></Link><details><summary aria-label="Account menu">•••</summary><div><Link href="/profile?section=profile">Account Settings</Link><SignOutButton label="Sign Out"/></div></details></>:<><Link href="/signup" className="new-button primary new-signup">Create a free account</Link><Link href="/login?callbackUrl=/">Sign in to PlayBound →</Link></>}</div>
 </aside>
 {/* On phones the list preferences appear only above the lists they change. */}
 <header className="new-topbar" data-lists={/^\/(discover|editions|mods|search)$/.test(pathname) || undefined}>
 <details key={pathname + (scope||"")} className="new-mobile-menu">
 <summary aria-label="Open navigation menu"><NavIcon name="menu" size={22}/></summary>
 <div className="new-mobile-menu-panel">
 <NewWordmark />
 <nav aria-label="Mobile navigation">{mainLinks}{workspaceLinks}{feedback}</nav>
 <button type="button" onClick={()=>openDiscordInvite(SITE_DISCORD_INVITE)}><NavIcon name="discord" size={20}/>Join Discord ↗</button>
 {status==="loading"?null:session?.user?<><Link href="/profile">My Profile</Link><Link href="/profile?section=profile">Account Settings</Link><SignOutButton label="Sign Out"/></>:<><Link href="/login?callbackUrl=/">Sign In</Link><Link href="/signup">Create a Free Account</Link></>}
 </div>
 </details>
 <button type="button" aria-label="Go back" className="pb-global-back" title="Back" onClick={() => {
   if (window.history.length > 1) router.back();
   else router.push(pathname === "/" ? "/discover" : "/");
 }}><ArrowLeft size={19} aria-hidden/></button>
 {/* /search has its own box that keeps the filters; two boxes, one empty, was confusing. */}
 {pathname!=="/search"&&<SiteSearch accountId={session?.user?.id} key={"search:"+pathname} placeholder={preview?"Search…":"Search all of PlayBound"}/>}<CatalogScope/><div className="pb-top-actions" aria-busy={status==="loading"}>{status==="loading"?null:session?.user?<><NotificationBell/><Link href="/profile" className="new-avatar pb-top-profile" aria-label="Your profile">{avatar}</Link></>:<><Link href="/login?callbackUrl=/" className="pb-top-signin">Sign in</Link><Link href="/signup" className="new-button primary new-signup">Sign up</Link></>}</div></header>
 </div>;
}
