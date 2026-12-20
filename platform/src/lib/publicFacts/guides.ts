import { needsPcDisc } from "@/lib/access/discOnly";
import { documentedSchemes } from "@/lib/controls/types";
import type { Game } from "@/lib/data/types";
import { isBrowserGame } from "@/lib/gameLaunch";

export type GuideKind = "install" | "controls";

/** Each promoted URL requires explicit editorial review independent of the UI rollout.
 * Absence means retain the legacy redirect, even during local development. */
export function guidePublished(game: Game, kind: GuideKind, reviewed = process.env.PLAYBOUND_REVIEWED_GUIDES ?? "") {
  if (game.status && game.status !== "published") return false;
  if (!reviewed.split(",").some(k => k.trim() === `${game.slug}/${kind}`)) return false;
  if (kind === "controls") {
    return documentedSchemes(game.controls).some(s => s.supported && (s.bindings?.length ?? 0) >= 4 &&
      (s.verified === true || /^https:\/\//i.test(s.sourceUrl ?? "")));
  }
  return !needsPcDisc(game.slug) && !isBrowserGame(game) && game.launcherInstall?.versionCheckStatus !== "broken" &&
    new Set(game.installSteps?.map(s => s.text.trim()).filter(Boolean)).size >= 3;
}

export function guideHref(game: Game, kind: GuideKind) {
  return guidePublished(game, kind) ? `/games/${game.slug}/${kind}` : `/games/${game.slug}?tab=${kind}`;
}
