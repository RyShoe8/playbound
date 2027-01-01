import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { launcherInstallBySlug } from "@/lib/data/launcherInstall";
import { isPcInstallCandidate } from "@/lib/launcherInstall";
import { catalogIntegrations } from "@/lib/integrations/overlay";
import type { CatalogIntegrations } from "@/lib/integrations/catalogConfig";
import { supportsLauncherParty, supportsMultiplayer } from "./support";
import { hostModesFor } from "./hostModes";
import { guidedPartySlugs, isPartyAdapterSlug } from "./partyAdapterSlugs";
import type { PartyCheck } from "./partyCoverage";

type CatalogGame = Game & { integrations?: CatalogIntegrations | null };

/** Resolve the same recipe for player-facing lists and admin reports. */
export function catalogRecipe(game: Game) {
  if (!isPcInstallCandidate(game)) return null;
  // The catalog has already resolved the database recipe. Treat it as a
  // unit, just as /games/[slug]/install and generated Official editions do.
  // Mixing in the old package can revive retired downloads and fixes.
  return game.launcherInstall ?? launcherInstallBySlug[game.slug] ?? null;
}

export function isPublicPartyEdition(ed: Edition) {
  return ed.visibility === "public" && ed.status === "active";
}

/** One decision per parent game. Modes describe configuration, never a live room. */
export function catalogParty(game: CatalogGame, editions: Edition[] = []): PartyCheck {
  const { slug } = game;
  const active = editions.filter(isPublicPartyEdition);
  const cfg = game.integrations ?? catalogIntegrations(slug);
  const recipe = catalogRecipe(game);
  const input = { ...game, editions: active, launcherInstall: recipe, integrations: cfg, partyLaunchable: undefined };
  const multiplayer = supportsMultiplayer(input);
  const modes = [...new Set([undefined, ...active.map(ed => ed.slug)].flatMap(ed => hostModesFor(slug, ed)))];
  const configured = modes.length > 0 || isPartyAdapterSlug(slug) || cfg?.party?.enabled === true;
  const decision = (state: PartyCheck["state"], detail: string): PartyCheck => ({
    state, modes, detail, multiplayer,
    launchable: state === "network" || state === "couch" || state === "together",
  });
  if (game.playboundSupported === false) return decision("excluded", "Excluded from the PlayBound catalog.");
  if (cfg?.party?.enabled === false) {
    const note = cfg.multiplayer?.notes?.trim();
    return decision("disabled", note ? "Party disabled · " + note : "Party disabled in the catalog.");
  }
  if (!multiplayer) return configured
    ? decision("conflict", "Party configuration exists but the game has no eligible multiplayer signal. Check tags and active public editions.")
    : decision("solo", "No multiplayer support declared.");

  // In-game friend instructions alone do not configure a desktop party.
  // Still report an explicit party enrollment or a network mode as a conflict.
  if (!game.browserPlayable && game.platforms?.length &&
      game.platforms.every(p => /^(android|ios)$/i.test(p.trim())) &&
      guidedPartySlugs.has(slug) && !modes.length && !cfg?.party && !cfg?.multiplayer) {
    return decision("mobile", "Mobile only. Invite friends in the game. Desktop party launch does not apply.");
  }

  const missingRecipe = isPcInstallCandidate(game) && (!recipe?.enabled || !recipe.kind);
  if (missingRecipe || !supportsLauncherParty(input)) {
    const reason = missingRecipe ? "No enabled desktop installer. Omitted from the launcher catalog."
      : slug === "rimworld" && !active.some(ed => ed.slug === "rimworld-together") ? "RimWorld Together must be public and active."
      : recipe?.kind === "external" ? "The external link has no supported party launch path. Check store detection and edition requirements."
      : "No supported party launch path. Check the install method and browser URL.";
    return decision(configured ? "conflict" : "missing", (configured ? "Configured but unavailable. " : "") + reason);
  }
  if (modes.some(mode => mode !== "couch")) return decision("network", "Party launch enabled. A network mode is configured for the game or a public edition.");
  if (modes.includes("couch")) return decision("couch", "Party launch enabled via couch streaming.");
  return decision("together", "Party launch enabled. Players meet in the game. No PlayBound host mode is configured.");
}

/** Pass only the resolved boolean to lightweight client cards. */
export function withPartyEligibility(game: Game, editions?: Edition[]): Game {
  return { ...game, partyLaunchable: catalogParty(game, editions).launchable };
}
