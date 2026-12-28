import { acceptsGame, type MatchGame, type PlayPreferences } from "./playPreferences";
import { type LibraryEditionRow } from "@/lib/library/installedEditions";
import { commonEditions } from "./commonEdition";

export type MatchInstall = LibraryEditionRow & { gameSlug: string; platform?: string };
export type MatchPlayer = { preferences: PlayPreferences; installs: MatchInstall[] };

/** Prefer compatible installed editions; never quietly match different mods/builds. */
export function selectMatchGame(games: (MatchGame & { requiredEditionSlug?: string | null })[], a: MatchPlayer, b: MatchPlayer) {
  const allowed = games.filter(game => acceptsGame(a.preferences, game) && acceptsGame(b.preferences, game));
  for (const game of allowed) {
    for (const left of a.installs.filter(row => row.gameSlug === game.slug)) {
      for (const right of b.installs.filter(row => row.gameSlug === game.slug)) {
        if ((left.platform || "desktop") !== (right.platform || "desktop")) continue;
        const [edition] = commonEditions([left,right],game.requiredEditionSlug);
        if (edition) return {game,editionSlug: edition === "official" && !game.requiredEditionSlug ? undefined : edition};
      }
    }
  }
  // Download consent applies to both people, as on the homepage.
  const game = allowed.find(g => g.free && a.preferences.downloads && b.preferences.downloads);
  return game ? { game, editionSlug: game.requiredEditionSlug || undefined } : null;
}
