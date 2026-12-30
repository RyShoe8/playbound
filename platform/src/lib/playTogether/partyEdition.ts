import { editionSupportsPartyPlay } from "@/lib/multiplayer/support";
import { editionLobbyClients, editionPartyClients } from "@/lib/multiplayer/partyClients";

export type PartyEditionOption = {
  slug: string;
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
  return gameSlug ? REQUIRED_PARTY_EDITIONS[gameSlug] ?? null : null;
}

/** Keep the party creation form and server on the same network client. */
export function partyLaunchEdition(gameSlug?: string | null, requested?: string | null) {
  const required = requiredPartyEditionSlug(gameSlug);
  if (gameSlug === "stalker-anomaly" || gameSlug === "populous-the-beginning" || required === "official" ||
      (gameSlug && Object.hasOwn(editionLobbyClients, gameSlug))) return required;
  return requested || required;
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
  const requiredSlug = requiredPartyEditionSlug(gameSlug);
  if (requiredSlug === "official") return requiredSlug;
  if (requiredSlug && editions.some((edition) => edition.slug === requiredSlug)) {
    return requiredSlug;
  }
  if (gameSlug && Object.hasOwn(editionLobbyClients, gameSlug)) return null;
  if (requiredSlug === "hx-coop" && editions.some(e => e.slug === "playbound-hx-coop")) return "playbound-hx-coop";
  if (editions.length <= 1) return null;

  const partyEditions = editions.filter(editionSupportsPartyPlay);
  const candidates = partyEditions.length > 0 ? partyEditions : editions;
  if (currentSlug && candidates.some((edition) => edition.slug === currentSlug)) {
    return currentSlug;
  }
  return (candidates.find((edition) => edition.isDefault) ?? candidates[0])?.slug ?? null;
}
