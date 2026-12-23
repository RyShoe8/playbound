import type { Game } from "./data/types";
import { countGames, uniqueGames } from "./catalogCounts";
import { listEditionsForGames } from "./editions";
import { activatableControlProfileCoverage } from "./controlProfiles/service";
import { summarizeCatalogEnhancements } from "./launcherEnhancements";
import { isLauncherInstallable } from "./launcher";

// Home and Launcher use the same published roster, edition visibility and
// activation rules. Ordering only affects which examples we display.
export async function catalogFeatures(games: Game[]) {
  const roster = uniqueGames(games);
  const [editionsByGame, controlCoverage] = await Promise.all([
    listEditionsForGames(roster, { includeInactive: false }),
    activatableControlProfileCoverage().catch(() => ({})),
  ]);
  const enhancements = summarizeCatalogEnhancements(
    roster,
    editionsByGame,
    controlCoverage,
  );
  const installable = roster.filter(isLauncherInstallable);
  return {
    installable,
    editionsByGame,
    enhancements,
    installableCount: countGames(installable),
  };
}
