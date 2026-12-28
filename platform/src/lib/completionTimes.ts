import estimates from "./completionTimes.json";
import { currentEditionSlug } from "./editionRedirects";

// Reviewed HowLongToBeat records from the March 2026 snapshot by b4n4n4p0wer.
// https://www.kaggle.com/datasets/b4n4n4p0wer/how-long-to-beat-video-game-playtime-dataset
// Each pair is [hours, number of reports] for that category alone.
const categories = [
  ["story", "Main story"],
  ["extras", "Main + side quests"],
  ["complete", "Completionist"],
] as const;
type RecordData = { id: number; title: string; original?: boolean; mainLabel?: string } &
  Partial<Record<typeof categories[number][0], number[]>>;
const records = new Map<string, RecordData>(Object.entries(estimates));

// Only carry the original campaign across reviewed engine and presentation
// changes. A conversion, expansion or multiplayer fork needs its own record.
const originalCampaigns = new Set([
  "caesar-3/julius", "chris-sawyers-locomotion/openloco", "syndicate-wars/syndwarsfx",
  "wing-commander-35th-anniversary-edition/wing-commander-rtx",
  "wing-commander-35th-anniversary-edition/wing-commander-reloaded",
  "daggerfall/daggerfall-unity", "diablo-hellfire/devilutionx",
  "dungeon-keeper-gold/classic-dos", "dungeon-keeper-gold/keeperfx",
  "morrowind/classic-goty", "morrowind/openmw",
  "quake-ii-enhanced/original", "re-volt-rvgl/rvgl-original",
  "stronghold-crusader-hd/ucp3", "theme-hospital/corsixth",
  "the-ur-quan-masters/uqm-08", "the-ur-quan-masters/uqm-hd",
  "the-ur-quan-masters/uqm-classic",
]);

export function completionTimes(gameSlug: string, editionSlug?: string) {
  const key = editionSlug ? gameSlug + "/" + currentEditionSlug(gameSlug, editionSlug) : gameSlug;
  const direct = records.get(key);
  const record = direct ?? (originalCampaigns.has(key) ? records.get(gameSlug) : undefined);
  if (!record) return null;
  const rows = categories.flatMap(([field, label]) => {
    const [hours, reports] = record[field] ?? [];
    if (!(hours > 0) || !Number.isFinite(hours) || !Number.isInteger(reports) || reports < 1) return [];
    const duration = hours < 1 ? Math.max(1, Math.round(hours * 60)) + " min"
      : (Math.round(hours * 2) / 2) + " h";
    // Keep small samples visible as individual player reports, even on touch screens.
    const sample = reports < 3 ? (reports === 1 ? "1 report" : "2 reports") : undefined;
    const displayLabel = field === "story" ? record.mainLabel ?? label
      : field === "extras" && record.mainLabel ? "Main + extras" : label;
    return [{ label: displayLabel, duration, hours, reports, sample }];
  });
  return rows.length ? {
    rows,
    scope: record.original || !direct ? "Original campaign · " + record.title : null,
    sourceUrl: "https://howlongtobeat.com/game/" + record.id,
  } : null;
}
