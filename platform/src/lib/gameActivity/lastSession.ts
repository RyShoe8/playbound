import { DAY } from "./stats";
import type { PartyPair, ProfileEvent, ProfileGame } from "./profile";

// This belongs only in the owner's private response. Never include co-player
// IDs, room handles or a reusable server address in a recap.
export function lastSession(games: ProfileGame[], plays: ProfileEvent[], pairs: PartyPair[]) {
  const visible = new Set(games.map((g) => g.slug));
  const receipts = new Map<string, ProfileEvent>();
  for (const row of plays) {
    if (
      !visible.has(row.slug) ||
      !row.id ||
      !Number.isFinite(row.at) ||
      !["game_ended", "game_finished"].includes(row.event) ||
      !row.duration ||
      row.duration <= 0 ||
      row.duration > DAY
    )
      continue;
    const key = JSON.stringify([row.slug, row.id]);
    const prior = receipts.get(key);
    // An offline retry should never move a completed game back to the top.
    if (!prior || prior.at > row.at) receipts.set(key, row);
  }
  let latest: ProfileEvent | undefined;
  for (const row of receipts.values()) if (!latest || row.at > latest.at) latest = row;
  if (!latest) return null;
  const last = latest;
  return {
    slug: last.slug,
    minutes: Math.max(1, Math.round(last.duration! / 60000)),
    edition: last.name || null,
    shared: !!last.party && pairs.some((p) => p.slug === last.slug && p.party === last.party),
  };
}
