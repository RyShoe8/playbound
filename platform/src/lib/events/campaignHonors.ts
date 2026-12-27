import {routeFor} from "./campaignRoutes";
import {duelForKey} from "../../../public/library-owned/duelStories.mjs";
import {duelPlan} from "./campaignDuels";
import type { Campaign } from "./campaign";
import type { AchievementTier } from "../gameActivity/stats";
import type { AchievementIconName } from "../gameActivity/achievementIcons";

type Badge = {
  id: string; name: string; description: string; glyph: AchievementIconName; tier: AchievementTier;
  value: number; goal: number; unlocked: boolean;
};

export function crewHonors(key:string,wins=0):Badge[]{
  const route=routeFor(key);
  if(!route)return [];
  return route.story.chapters.map((chapter,i)=>({
    id:key+":stage-"+(i+1),name:chapter.name,description:"Clear "+chapter.name+" with your crew in "+route.story.title+".",
    glyph:(["rocket","medal","trophy"] as const)[i],tier:(["bronze","silver","gold"] as const)[i],
    value:Math.min(wins,i+1),goal:i+1,unlocked:wins>i,
  }));
}

export function campaignHonors(c: Campaign, viewer?: string | null): Badge[] {
  const et = c.template.key === "dead-letter";
  const route=routeFor(c.template.key);
  const duel=duelForKey(c.template.key);
  if (!route && !et && !duel && c.template.key !== "northline-duel") return [];
  const me = viewer ? c.players.find(p => !p.bot && p.id === viewer) : undefined;
  const source = route?route.key+"-v1":duel?duelPlan(duel.slug)!.source:et ? "etlegacy-objective-v1" : "openra-server-replay-v1";
  const seen = new Set<string>();
  const results: ("win"|"loss"|"draw")[] = [];
  const roles = new Set<string>();
  // Only applyFinal writes evidence. Do not infer a win from a recap, a
  // scheduled chapter, the party roster, a demo, or a replayed delivery.
  if (me && c.source === source && c.template.version === 1) {
    for (const [index, chapter] of c.chapters.slice(0,c.next).entries()) {
      const match = chapter.evidence;
      if (!match || match.source !== source || match.build !== c.build ||
          match.gameSlug !== c.gameSlug || match.editionSlug !== c.editionSlug ||
          match.mapId !== chapter.mapId || match.attempt !== chapter.attempts.at(-1) ||
          !match.matchId || seen.has(match.matchId) ||
          !match.players.some(p => p.id === me.id && !p.bot && p.team === me.team)) continue;
      if(route && (index!==results.length || route.maps[index]!==match.mapId || !match.objective?.met ||
          route.slug!==c.gameSlug||route.build!==c.build||route.edition!==c.editionSlug||match.players.length!==route.seats))break;
      seen.add(match.matchId);
      const won = match.winner === me.team;
      results.push(won ? "win" : match.winner ? "loss" : "draw");
      if (won && et) roles.add((index % 2 === 0) === (c.players[0].team === me.team) ? "attack" : "defense");
    }
  }
  const wins = results.filter(result => result === "win").length;
  if(route)return crewHonors(route.key,wins);
  const recovered = results.some((result, i) => result === "win" && results[i-1] === "loss");
  const badge = (id:string, name:string, description:string, glyph:AchievementIconName,
    tier:AchievementTier, count:number, goal:number): Badge => ({
    id:c.template.key + ":" + id, name, description, glyph, tier,
    value:Math.min(goal,count), goal, unlocked:count >= goal,
  });
  if (duel) {
    const [first,rally,most,sweep] = duel.honors;
    return [
      badge("first", first, "Finish your first match.", "rocket", "bronze", results.length, 1),
      badge("rally", rally, "Win the match right after a loss.", "fire", "silver", Number(recovered), 1),
      badge("majority", most, "Win two matches in one campaign.", "trophy", "gold", wins, 2),
      badge("sweep", sweep, "Win all three matches in one campaign.", "crown", "platinum", wins, 3),
    ];
  }
  return [
    badge("first", et ? "Mail call" : "All aboard", "Finish your first mission.", "rocket", "bronze", results.length, 1),
    et ? badge("roles", "Special delivery", "Win on both attack and defense in one campaign.", "medal", "silver", roles.size, 2)
       : badge("rally", "Back on track", "Win the duel immediately after a loss.", "fire", "silver", Number(recovered), 1),
    badge("majority", et ? "Signed and sealed" : "Right of way", "Win three missions in one campaign.", "trophy", "gold", wins, 3),
    badge("finish", et ? "Return receipt" : "End of the line", "Play all five missions in one campaign.", "star", "gold", results.length, 5),
    badge("sweep", et ? "No loose ends" : "Express service", "Win all five missions in one campaign.", "crown", "platinum", wins, 5),
  ];
}

export type CampaignHonor = ReturnType<typeof campaignHonors>[number];

/** Best single-run progress per badge. Two short campaigns never add up to a sweep. */
export function careerHonors(runs: Campaign[], viewer: string) {
  const best = new Map<string, CampaignHonor>();
  for (const run of runs) {
    if (run.source === "local-demo" || !run.players.some(p => p.id === viewer && !p.bot)) continue;
    for (const award of campaignHonors(run,viewer)) {
      if (!best.has(award.id) || award.value > best.get(award.id)!.value) best.set(award.id, award);
    }
  }
  return [...best.values()];
}
