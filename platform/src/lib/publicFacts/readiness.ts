import { needsPcDisc } from "@/lib/access/discOnly";
import { isBaseGameRequirement } from "@/lib/access/resolver";
import { hasControls } from "@/lib/controls/types";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import type { CatalogModPublic } from "@/lib/mods";
import { modSourceUnavailable } from "@/lib/modSourceReview";
import { sizeLabel } from "@/lib/seo";
import { hardwareFacts, multiplayerFacts } from "./details";
import { comparison, editionFacts, modFacts, technicalFacts } from "./index";

function entries(fields: Record<string, string | undefined | null>) {
  return Object.entries(fields).flatMap(([label, raw]) => {
    const value = raw?.trim();
    return value && !/^(?:unknown|n\/a|not listed|tbd|undefined|null|-+)$/i.test(value)
      ? [[label, value] as const] : [];
  });
}

function download(mb: number) {
  return Number.isFinite(mb) && mb > 0 ? sizeLabel(mb) : undefined;
}

function hasTechnicalData(game: Game, edition?: Edition) {
  const { saves, setup } = technicalFacts(game, edition);
  return !!(saves.length || setup.length || hardwareFacts({ game, edition }).some(([key]) => key !== "Sources"));
}

// Use the same public, effective values for eligibility, the page and the coverage report.
export function gameOptions(game: Game, editions: Edition[]) {
  const ownership = needsPcDisc(game.slug) ? "You’ll need the original PC disc to play." :
    isBaseGameRequirement(game.access) ? "You need your own copy of the base game or its original files." : null;
  const controls = hasControls(game.controls) || !!(game.controls?.unlistedControllerSource && game.controls.notes?.trim());
  const online = multiplayerFacts({ game });
  const matrix = comparison(game, editions);
  const rows = entries({
    "Available on": game.platforms?.join(", "),
    "Play modes": game.features?.filter(f => /^(single[- ]?player|multiplayer|online multiplayer|local multiplayer|co-?op|split screen|lan support|dedicated servers)$/i.test(f)).join(", "),
    "Max players": !online && game.maxPlayers && game.maxPlayers > 1 ? String(game.maxPlayers) : undefined,
    "Download size": download(game.sizeMB),
    "Version": game.launcherInstall?.enabled ? game.launcherInstall.versionLabel : undefined,
  });
  const audience = !!entries({ best: game.bestFor?.[0], caution: game.notFor?.[0] }).length;
  const ready = !!(matrix || ownership || online || controls || hasTechnicalData(game) ||
    rows.length >= 2 || (rows.length && (audience || entries({ min: game.systemRequirements?.min }).length)));
  return { ready, rows, audience, ownership, controls, online, matrix };
}

function documentation(raw?: string | null) {
  if (!raw || !URL.canParse(raw)) return;
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".") ||
      url.hostname.endsWith(".local") || /^[\d.]+$/.test(url.hostname) ||
      (url.search && !/^\?t=\d+$/.test(url.search))) return;
  return { href: url.href, label: /\.pdf$/i.test(url.pathname) ? "Read the guide (PDF)" : "Read the guide" };
}

export function editionOptions(game: Game, edition: Edition, siblings: Edition[]) {
  const { facts } = editionFacts(game, edition);
  const compare = comparison(game, [edition, ...siblings]);
  const rows = entries(Object.fromEntries(["Best for", "Less suited to", "Original game", "Installation",
    "Platforms", "Features", "Version", "Controller support", "Languages"].map(key => [key, facts[key]])));
  rows.push(...entries({ "Additional requirements": edition.requirements?.notes }));
  const reference = documentation(edition.links?.wiki);
  const ready = !!(compare || (reference && rows.length) || rows.length >= 2 || hasTechnicalData(game, edition));
  return { ready, rows, facts, compare, reference };
}

export function modOptions(mod: CatalogModPublic, game?: Game, edition?: Edition, now = Date.now()) {
  const held = modSourceUnavailable(mod);
  const rows = entries(Object.fromEntries(modFacts(mod, now)));
  // A generic compatibility disclaimer and a download route alone add no guidance.
  const ready = !!(mod.editionSlug || rows.some(([label]) => label !== "Compatibility" || mod.compatibility?.trim()) ||
    (!held && mod.versionCheckStatus !== "broken" && download(mod.sizeMB)));
  if (!held && mod.versionCheckStatus !== "broken") {
    const platforms = mod.editionSlug ? edition?.platforms : game?.platforms;
    const overlap = mod.platforms?.filter(os => platforms?.includes(os));
    const narrower = platforms?.length && mod.platforms?.length && overlap && overlap.length < mod.platforms.length;
    rows.push(...entries({
      "Where you can use both": narrower ? overlap.join(", ") || "We couldn’t find a platform they have in common. Ask the mod’s creator before installing." : undefined,
      "Required edition setup": edition?.installMethod === "playbound_installer" && edition.installConfig?.playbound_installer?.requiresBaseDir
        ? "Install the original game first." : undefined,
      "Mod download size": download(mod.sizeMB),
      "Where to get it": mod.downloadKind === "external" ? "Download from the creator’s site" :
        mod.downloadKind === "github-zip" ? "GitHub archive" : mod.downloadKind === "direct-zip" ? "Direct download" : undefined,
    }));
  }
  return { ready, rows };
}
