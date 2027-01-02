import { editionSupportsPartyPlay } from "@/lib/multiplayer/support";
import { editionPartyClients, hasSteamPartyClients, matchesPartyClient } from "@/lib/multiplayer/partyClients";
import { catalogIntegrations } from "@/lib/integrations/overlay";
import type { Edition } from "@/lib/editionTypes";

/** A browser edition can still require user-provided data files. The
 * browser handles that selection, outside the desktop install inventory. */
export function partyBrowserEditionUrl(edition?: Edition): string | undefined {
  if (!edition || edition.virtual || edition.installMethod !== "browser" ||
      edition.status !== "active" || edition.visibility !== "public" || !editionSupportsPartyPlay(edition)) return;
  const href = edition.installConfig?.browser?.playUrl;
  if (!href) return;
  try {
    const url = new URL(href);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { return; }
}

export type PartyEditionOption = {
  slug: string;
  status?: string;
  visibility?: string;
  virtual?: boolean;
  isDefault?: boolean;
  features?: string[];
  tags?: string[];
  type?: string;
  name?: string;
  shortDescription?: string;
};

const REQUIRED_PARTY_EDITIONS: Readonly<Record<string, string>> = {
  "syndicate-wars": "official",
  "battlefield-1943": "reborn",
  "rollercoaster-tycoon": "openrct2",
  "final-fantasy-xi": "horizon",
  ...editionPartyClients,
  "stalker-anomaly": "xrrazom-slim",
  freedoom: "zandronum",
  rimworld: "rimworld-together",
  // Daggerfall Online is the networked client; the other Daggerfall editions are singleplayer.
  daggerfall: "daggerfall-online",
  "deus-ex-goty-edition": "hx-coop",
  // OpenMW is the SP remaster default; parties need TES3MP.
  morrowind: "tes3mp",
  "resident-evil": "shattered",
};

/** Editions whose network protocol is the only one supported by a party adapter. */
export function requiredPartyEditionSlug(gameSlug?: string | null): string | null {
  if (catalogIntegrations(gameSlug)?.multiplayer?.virtualLan?.baseOnly) return "official";
  return gameSlug ? REQUIRED_PARTY_EDITIONS[gameSlug] ?? null : null;
}

/** Keep the party creation form and server on the same network client. */
export function partyLaunchEdition(gameSlug?: string | null, requested?: string | null) {
  const required = requiredPartyEditionSlug(gameSlug);
  if (required === "hx-coop" && requested === "playbound-hx-coop") return requested;
  return required || requested || null;
}

/** Share the install choices with the server. A named client can be the
 * only entry, even when the parent also has a store installer. */
export function partyEditionOptions<T extends PartyEditionOption>(
  editions: readonly T[], gameSlug?: string | null
): T[] {
  const visible = editions.filter(e => (!e.status || e.status === "active") &&
    (!e.visibility || e.visibility === "public"));
  if (gameSlug && catalogIntegrations(gameSlug)?.multiplayer?.virtualLan?.baseOnly) {
    return visible.filter(e => e.virtual && e.slug === "official");
  }
  const required = requiredPartyEditionSlug(gameSlug);
  if (required) {
    const match = visible.filter(e => e.slug === required);
    if (!match.length && required === "hx-coop") return visible.filter(e => e.slug === "playbound-hx-coop");
    return match;
  }
  const network = visible.filter(editionSupportsPartyPlay);
  if (gameSlug && hasSteamPartyClients(gameSlug)) return network.filter(ed => matchesPartyClient(gameSlug, ed));
  // A synthesized Official entry can inherit the base game's party route.
  // Never offer arbitrary solo builds because a feature tag is missing.
  return network.length ? network : visible.filter(e => e.virtual && e.slug === "official");
}

/**
 * Keep a party on a network-capable edition, even when an older party record
 * still names the game's general-purpose singleplayer default.
 */
export function preferredPartyEditionSlug(
  editions: PartyEditionOption[],
  currentSlug?: string | null,
  gameSlug?: string | null
): string | null {
  if (requiredPartyEditionSlug(gameSlug) === "official") return "official";
  const candidates = partyEditionOptions(editions, gameSlug);
  if (currentSlug && candidates.some((edition) => edition.slug === currentSlug)) {
    return currentSlug;
  }
  if (editions.length <= 1 && candidates[0]?.slug === "official") return null;
  return (candidates.find((edition) => edition.isDefault) ?? candidates[0])?.slug ?? null;
}
