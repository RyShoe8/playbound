import { libraryCampaign } from "./campaignLibrary";
import type { Campaign } from "./campaign";
import type { AchievementTier } from "../gameActivity/stats";
import type { AchievementIconName } from "../gameActivity/achievementIcons";

type Badge = {
  id: string; name: string; description: string; glyph: AchievementIconName; tier: AchievementTier;
  value: number; goal: number; unlocked: boolean;
};

/** The same four badges in every openly licensed campaign, from recorded missions only. */
function libraryHonors(c: Campaign, viewer?: string | null): Badge[] {
  const done = c.chapters.slice(0, c.next).filter(ch => ch.evidence?.source === c.source && ch.evidence.attempt === ch.attempts.at(-1) &&
    ch.evidence.players.some(p => p.id === viewer && !p.bot));
  const won = done.filter(ch => ch.evidence!.winner).length;
  const total = c.chapters.length;
  const badge = (id: string, name: string, description: string, glyph: AchievementIconName, tier: AchievementTier, count: number, goal: number): Badge => ({
    id: c.template.key + ":" + id, name, description, glyph, tier, value: Math.min(goal, count), goal, unlocked: count >= goal,
  });
  return [
    badge("first", "First page", "Finish your first mission.", "rocket", "bronze", done.length, 1),
    ...(total > 3 ? [badge("half", "Past the middle", "Finish half of the missions.", "medal", "silver", done.length, Math.ceil(total / 2))] : []),
    ...(total > 1 ? [badge("finish", "The whole story", "Play every mission in one campaign.", "star", "gold", done.length, total)] : []),
    badge("sweep", "Not one step back", "Win every mission in one campaign.", "crown", "platinum", won, total),
  ];
}

export function campaignHonors(c: Campaign, viewer?: string | null): Badge[] {
  if (libraryCampaign(c.template.key)) return libraryHonors(c, viewer);
  const et = c.template.key === "dead-letter";
  if (!et && c.template.key !== "northline-duel") return [];
  const me = viewer ? c.players.find(p => !p.bot && p.id === viewer) : undefined;
  const source = et ? "etlegacy-objective-v1" : "openra-server-replay-v1";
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
      seen.add(match.matchId);
      const won = match.winner === me.team;
      results.push(won ? "win" : match.winner ? "loss" : "draw");
      if (won && et) roles.add((index % 2 === 0) === (c.players[0].team === me.team) ? "attack" : "defense");
    }
  }
  const wins = results.filter(result => result === "win").length;
  const recovered = results.some((result, i) => result === "win" && results[i-1] === "loss");
  const badge = (id:string, name:string, description:string, glyph:AchievementIconName,
    tier:AchievementTier, count:number, goal:number): Badge => ({
    id:c.template.key + ":" + id, name, description, glyph, tier,
    value:Math.min(goal,count), goal, unlocked:count >= goal,
  });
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
