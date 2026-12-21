import {plannerData} from "./plannerData";
import { rentalPlayerLimit } from "@/lib/gameHost/playerLimits";
import { planIncludes } from "./planFit";
import { cacheLife, cacheTag } from "next/cache";
import dbConnect from "@/lib/db";
import { offeredGames } from "./servers";
import { HOSTING_TIER_TAG, loadPublicTier, publicGames, type PublicHostingGame } from "./publicTier";
import { HOSTING_TIER_KEYS, type HostingTier } from "./tier";
import { hostingChoices } from "./publicLineup";

// Use the same region, edition inheritance and size limits as Create server.
// One query batch covers every package. A smaller plan can use any fitting size.
export async function packageLineup(tier: HostingTier, live: boolean): Promise<PublicHostingGame[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(HOSTING_TIER_TAG, "hosting-inventory", "games", "editions");
  const region = tier.regions.find(r => r.salesEnabled);
  const largest = Math.max(0, ...tier.packages.filter(p => p.enabled !== false).map(p => p.slots));
  // A closed plan previews its hardware grouping. Do not withdraw games
  // currently included with Basic while the upgrade plans have no checkout.
  if (!tier.arenaRevision && !tier.salesEnabled && tier.key !== "basic") {
    tier={...tier,games:tier.games.filter(g=>planIncludes(tier.key,g.profileKey))};
  }
  if (!live) return publicGames(tier);
  if (tier.arenaRevision && tier.salesEnabled && (!region || !largest)) return [];
  if (!region || !largest || !tier.salesEnabled) {
    const fallback=publicGames(tier);
    return fallback.map(game=>({...game,options:[
      ...(game.hasBase?[{slug:"",name:"Base game"}]:[]),
      ...game.editions.map(slug=>({slug,name:hostingChoices({...game,options:undefined,hasBase:false,editions:[slug]})[0]}))
    ].map(o=>({...o,min:game.gameSlug==="valheim"?10:Math.max(2,tier.minAllocation||2),
      max:Math.min(tier.maxSlotsSold,rentalPlayerLimit(game.gameSlug+":"+(o.slug||"base")))}))}));
  }
  await dbConnect();
  const offers = (await Promise.all(tier.regions.filter(r=>r.salesEnabled).map(r=>offeredGames(tier,r.key,largest)))).flat();
  const grouped = new Map<string, PublicHostingGame>();
  for (const offer of offers) {
    const { gameSlug, gameTitle, sizes } = offer;
    const game: PublicHostingGame = grouped.get(gameSlug) ?? { gameSlug, title: gameTitle, hasBase: false, editions: [], options: [] };
    const slug = offer.editionSlug || "";
    if (game.options!.some(o => o.slug === slug)) continue;
    if (slug) game.editions.push(slug);
    else game.hasBase = true;
    const label = hostingChoices({ gameSlug, title: gameTitle, editions: [slug], hasBase: false })[0];
    const name = slug ? (offer.editionTitle === slug.replace(/-/g," ") ? label : offer.editionTitle || label) : "Base game";
    game.options!.push({ slug, name, min: Math.min(...sizes), max: Math.max(...sizes) });
    grouped.set(gameSlug, game);
  }
  return [...grouped.values()];
}

export async function hostingPageSlugs() {
  const data=await plannerData();
  if(data.online)return [...new Set(data.games.map(g=>g.slug))];
  const lineups = await Promise.all(HOSTING_TIER_KEYS.map(async key => {
    const { tier, live } = await loadPublicTier(key);
    return packageLineup(tier, live);
  }));
  return [...new Set(lineups.flatMap(games => games.map(game => game.gameSlug)))];
}
