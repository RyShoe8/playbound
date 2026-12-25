import { uniqueGames, visibleCatalogGames } from "@/lib/catalogCounts";
import type { PartyHostMode } from "./adapters";

export const partyLabels = {
  network: "Network mode",
  couch: "Couch only",
  together: "Launch together",
  mobile: "Mobile only",
  conflict: "Setup conflict",
  missing: "Missing route",
  disabled: "Disabled",
  solo: "No multiplayer",
  excluded: "Outside catalog",
} as const;
export type PartyState = keyof typeof partyLabels;
export type PartyCheck = {
  state: PartyState;
  launchable: boolean;
  multiplayer: boolean;
  modes: PartyHostMode[];
  detail: string;
};
export type PartyFilter = PartyState | "launchable" | "all";

export function partyCoverage<T extends { slug: string; partyCheck?: PartyCheck }>(reports: T[], published = false) {
  const games = published ? visibleCatalogGames(reports.filter(r => r.partyCheck?.state !== "excluded")) : uniqueGames(reports);
  const groups = new Map<PartyFilter, T[]>();
  groups.set("all", games);
  groups.set("launchable", games.filter(r => r.partyCheck?.launchable));
  for (const state of Object.keys(partyLabels) as PartyState[]) {
    groups.set(state, games.filter(r => r.partyCheck?.state === state));
  }
  return groups;
}

/** Compare membership, not just totals. Fail the check if a response is incomplete. */
export function comparePartyLists(expected: { slug: string }[], launcher: unknown, marketing: unknown) {
  function read(rows: unknown, needsFlag: boolean) {
    if (!Array.isArray(rows)) throw new Error("Party list unavailable");
    const seen = new Set<string>();
    const eligible = new Set<string>();
    for (const row of rows) {
      if (typeof row?.slug !== "string" || !row.slug.trim() || seen.has(row.slug)
        || (needsFlag && typeof row.partyLaunchable !== "boolean")) {
        throw new Error("Incomplete or duplicate catalog entry");
      }
      seen.add(row.slug);
      if (!needsFlag || row.partyLaunchable) eligible.add(row.slug);
    }
    return eligible;
  }
  const catalog = new Set(expected.map(game => game.slug));
  const client = read(launcher, true);
  const promo = read(marketing, false);
  const differences = [...new Set([...catalog, ...client, ...promo])].sort()
    .filter(slug => catalog.has(slug) !== client.has(slug) || catalog.has(slug) !== promo.has(slug))
    .map(slug => ({ slug, expected: catalog.has(slug), launcher: client.has(slug), marketing: promo.has(slug) }));
  return { expected: catalog.size, launcher: client.size, marketing: promo.size, differences };
}
