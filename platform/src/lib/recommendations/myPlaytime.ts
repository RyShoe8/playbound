import { isBaseEditionSlug } from "../playTogether/editionMatch";

type PlayStat = { _id: {id: string; edition: string}; ms: number };

// Only the account holder gets their own totals. Playtime for friends remains
// subject to the opt-in and visibility checks in gameCircle.
export function myPlaytime(stats: PlayStat[], viewer: string | null) {
  const totals = new Map<string, number>();
  if (!viewer) return [];
  for (const row of stats) {
    if (row._id.id !== viewer || !Number.isFinite(row.ms) || row.ms <= 0) continue;
    const key = isBaseEditionSlug(row._id.edition) ? "official" : row._id.edition;
    totals.set(key, (totals.get(key) ?? 0) + row.ms);
  }
  return Array.from(totals, ([edition, ms]) => {
    const minutes = Math.floor(ms / 60000);
    const hours = Math.floor(minutes / 60);
    const time = hours ? [hours + "h", minutes % 60 ? minutes % 60 + "m" : ""].filter(Boolean).join(" ")
      : minutes ? minutes + "m" : "<1m";
    return { edition, label: time + " played" };
  });
}
