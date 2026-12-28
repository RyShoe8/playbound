import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import { panelTour } from "@/lib/dedicatedHosting/panelTour";
import { NextResponse } from "next/server";
import { CONTIGUOUS_US_STATE_PATHS } from "@/components/hosting/usStates";
import { regionMapPoint } from "@/components/hosting/HostingRegionMap";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { hostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import { loadHostingInventory } from "@/lib/dedicatedHosting/inventory";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { hostingChoices, featuredServers, lineupCounts, rankedHostingGames } from "@/lib/dedicatedHosting/publicLineup";
import { packageLineup } from "@/lib/dedicatedHosting/packageLineup";
import { hostingPlaces } from "@/lib/dedicatedHosting/hostingPlaces";
import { loadPublicTier } from "@/lib/dedicatedHosting/publicTier";

/**
 * Everything the website's /hosting page shows, as JSON, so the launcher's My
 * servers page can draw the same promo for a player without an active plan.
 * Public and read-only: it is the same data the public page renders.
 */
const FEATURES = [
  "Switch games whenever you want",
  "Split slots across different servers or games",
  "Back up and restore supported worlds",
  "Manage maps and players from PlayBound",
  "List public servers on PlayBound.club",
];

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const [tiers,marketing,inventory,popular,planner] = await Promise.all([
    Promise.all((["basic","pro","extreme"] as const).map(key=>loadPublicTier(key))),
    loadHostingMarketing(),loadHostingInventory(),mostPopularGameSlugs(1000).catch(()=>[] as string[]),plannerData(),
  ]);
  const lineups=await Promise.all(tiers.map(async ({tier,live})=>rankedHostingGames(await packageLineup(tier,live),inventory,popular)));
  const art=await hostingGameArt([...new Set(lineups.flatMap(games=>games.map(g=>g.gameSlug)))]);
  const absolute=(value?:string|null)=>value?.startsWith("/")?origin+value:value||null;
  const plans=tiers.map(({tier,live},i)=>{
    const games=lineups[i];
    const region=tier.regions.find(r=>r.salesEnabled);
    return {
      key:tier.key,name:["Basic","Pro","Extreme"][i],
      available:live&&tier.salesEnabled&&!!region,
      region:region?.label||"Region pending",regionKey:region?.key||"",
      packages:tier.packages.filter(p=>p.enabled!==false).sort((a,b)=>a.order-b.order).map(({slots,priceCents})=>({slots,priceCents})),
      features:[...FEATURES,`Keep ${tier.backupRetention} backups per server`,"All party games included",
        ...(marketing.boost.enabled?[`Bring your Crew for up to ${marketing.boost.seats} extra party slots when the community pool has room`]:[])],
      ...lineupCounts(games),
      hero:featuredServers(games).map(({gameSlug:slug,title:name})=>({slug,name,cover:absolute(art[slug]?.coverImage)})).filter(g=>g.cover),
      games:games.map(game=>({slug:game.gameSlug,title:game.title,editions:game.editions,choices:hostingChoices(game),
        options:game.options,cover:absolute(art[game.gameSlug]?.coverImage)})),
      regions:tier.regions.filter(r=>r.salesEnabled).map(r=>({key:r.key,label:r.label,point:r.latitude!=null&&r.longitude!=null?regionMapPoint(r.latitude,r.longitude):null})),
    };
  });
  return NextResponse.json({
    ...plans[0],plans,planner,places:hostingPlaces(tiers,planner.plans),panelTour,boost:marketing.boost,statePaths:CONTIGUOUS_US_STATE_PATHS,partyImage:origin+"/hosting-party.png",
    partyGames:marketing.partyGames.map(({slug,title,coverImage,origin,editions})=>({slug,title,cover:absolute(coverImage),origin,editions})),
  },{headers:{"Cache-Control":"public, s-maxage=60, stale-while-revalidate=60","Access-Control-Allow-Origin":"*"}});
}
