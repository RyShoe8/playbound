import { catalogIntegrations } from "@/lib/integrations/overlay";

/** Games we intend to add to Dedicated Basic but cannot currently provision.
 * These are informational listings, never tier profiles or server choices. */
export const PENDING_DEDICATED_GAMES = [
  {
    gameSlug: "unreal-tournament",
    title: "Unreal Tournament (1999)",
    requirement: "Private Deathmatch and Capture the Flag staging only. Verify patch compatibility, remote joins and customer isolation. Updates require manual review.",
  },
  {
    gameSlug: "openspades",
    title: "OpenSpades",
    requirement: "Private Piqueserver staging only. Confirm remote joins and isolated customer rooms. Package updates require operator review.",
  },
  {
    gameSlug: "fistful-of-frags",
    title: "Fistful of Frags",
    requirement: "Private staging only. Verify Steam registration, remote joins, per-room isolation and restore before rentals.",
  },
  {
    gameSlug: "no-more-room-in-hell",
    title: "No More Room in Hell",
    requirement: "Private staging only. Verify Steam registration, remote joins, per-room isolation and restore before rentals.",
  },
  {
    gameSlug: "arma-3",
    title: "Arma 3",
    requirement: "Anonymous SteamCMD rejected app 233780. Provision the server using an authorized account, then test a mission with matching keys and mods.",
  },
  {
    gameSlug: "project-reality-bf2",
    title: "Project Reality: BF2",
    requirement: "Requires an approved Project Reality server license and the matching server files before staging.",
  },
  {
    gameSlug: "star-wars-jedi-knight-jedi-academy",
    title: "Jedi Academy",
    requirement: "OpenJK needs original Jedi Academy assets. Stage licensed base PK3 files with the matching multiplayer server before testing.",
  },
  {
    gameSlug: "monster-hunter-frontier",
    title: "Monster Hunter Frontier",
    requirement: "Erupe requires a compatible client, quest data and PostgreSQL. Verify data permissions, persistent accounts and backup recovery before hosting.",
  },
  {
    gameSlug: "s-t-a-l-k-e-r-call-of-pripyat",
    title: "S.T.A.L.K.E.R.: Call of Pripyat",
    requirement: "No matching server runtime staged. Verify the Call of Pripyat game data, patch and multiplayer connection separately from Shadow of Chornobyl.",
  },
  {
    gameSlug: "s-t-a-l-k-e-r-shadow-of-chernobyl",
    title: "S.T.A.L.K.E.R.: Shadow of Chornobyl",
    requirement: "No matching server runtime staged. Verify the Shadow of Chornobyl game data, patch and multiplayer connection. Existing LAN parties use a player host.",
  },
  {
    gameSlug: "renegade-x",
    title: "Renegade X",
    requirement: "The party adapter uses player hosting. Stage a compatible Windows server package and verify unattended startup, query, join and restart on Linux.",
  },
  {
    gameSlug: "aneurism-iv",
    title: "ANEURISM IV",
    requirement: "Steam authentication and isolated network startup are configured. Customer hosting still needs a private runtime identity and filesystem boundary before multiple customer rooms are enabled.",
  },
  {
    gameSlug: "risk-of-rain-2",
    title: "Risk of Rain 2",
    requirement: "Steam app 1180760 build 20243729 has an empty public Windows depot (1180761). Verify a usable server executable before testing joins.",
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
