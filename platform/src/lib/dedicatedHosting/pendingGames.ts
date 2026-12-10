import { catalogIntegrations } from "@/lib/integrations/overlay";

/** Games we intend to add to Dedicated Basic but cannot currently provision.
 * These are informational listings, never tier profiles or server choices. */
export const PENDING_DEDICATED_GAMES = [
  {
    gameSlug: "aneurism-iv",
    title: "ANEURISM IV",
    requirement: "Steam authentication and isolated network startup are configured. Customer hosting still needs a private runtime identity and filesystem boundary before multiple customer rooms are enabled.",
  },
  {
    gameSlug: "risk-of-rain-2",
    title: "Risk of Rain 2",
    requirement: "Needs a usable Windows server download and a successful Linux-hosted client join test.",
  },
  {
    gameSlug: "starbound",
    title: "Starbound",
    requirement: "Needs server files from a Steam account that owns the game; anonymous SteamCMD did not provide them.",
  },
  {
    gameSlug: "stardew-valley",
    title: "Stardew Valley",
    requirement: "Needs a licensed game install and a verified headless server setup.",
  },
] as const;

const pendingSlugs = new Set<string>(PENDING_DEDICATED_GAMES.map((game) => game.gameSlug));

export function isPendingDedicatedGame(gameSlug: string): boolean {
  return pendingSlugs.has(gameSlug) || Boolean(catalogIntegrations(gameSlug)?.dedicatedServerPending);
}

export function isPendingDedicatedProfile(profileKey: string): boolean {
  return isPendingDedicatedGame(profileKey.split(":", 1)[0]);
}
