import { withPartyEligibility } from "./multiplayer/catalogParty";
import type { Game } from "./data/types";
import { countGames, uniqueGames } from "./catalogCounts";
import { partyEditionsForGames } from "@/lib/multiplayer/partyEditions.server";
import { activatableControlProfileCoverage } from "./controlProfiles/service";
import { summarizeCatalogEnhancements } from "./launcherEnhancements";
import { isLauncherInstallable } from "./launcher";

// Home and Launcher use the same published roster, edition visibility and
// activation rules. Ordering only affects which examples we display.
export async function catalogFeatures(games: Game[], examplesPerKey?: number) {
  const roster = uniqueGames(games);
  const [editionsByGame, controlCoverage] = await Promise.all([
    partyEditionsForGames(roster),
    activatableControlProfileCoverage().catch(() => ({})),
  ]);
  const gamesWithParty = roster.map(game => withPartyEligibility(game, editionsByGame.get(game.slug)));
  const enhancements = summarizeCatalogEnhancements(
    gamesWithParty,
    editionsByGame,
    controlCoverage,
    examplesPerKey,
  );
  const installable = roster.filter(isLauncherInstallable);
  return {
    installable,
    gamesWithParty,
    editionsByGame,
    enhancements,
    installableCount: countGames(installable),
  };
}
