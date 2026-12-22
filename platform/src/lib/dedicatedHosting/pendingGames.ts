import { enrolledRentalKeys, trialByProfile } from "../gameHost/stagingGames";
import { catalogIntegrations } from "@/lib/integrations/overlay";

/** Games we intend to add to Dedicated Basic but cannot currently provision.
 * These are informational listings, never tier profiles or server choices. */
export const PENDING_DEDICATED_GAMES = [
  {
    gameSlug: "project-reality-bf2",
    title: "Project Reality: BF2",
    requirement: "Requires an approved Project Reality server license and the matching server files before staging.",
  },
  {
    gameSlug: "star-wars-jedi-knight-jedi-academy",
    title: "Jedi Academy",
    requirement: "OpenJK dependencies, private room credentials and read-only mounts passed offline checks. Supply licensed Jedi Academy base assets0.pk3 through assets3.pk3. Jedi Outcast files are incompatible.",
  },
  {
    gameSlug: "monster-hunter-frontier",
    title: "Monster Hunter Frontier",
    requirement: "Erupe 9.4.1 passed offline content isolation, account and save recovery checks. Confirm commercial quest rights, connect private networking and member credentials, and verify a compatible client.",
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
    gameSlug: "risk-of-rain-2",
    title: "Risk of Rain 2",
    requirement: "Steam app 1180760 build 20243729 has an empty public Windows depot (1180761). Verify a usable server executable before testing joins.",
  },
  {
    gameSlug: "starbound",
    title: "Starbound",
    requirement: "SteamCMD rejected anonymous installation of server tool 533830 with No subscription. Supply server files from an account that owns Starbound.",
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
  if (profileKey.startsWith("renegade-x:")) return profileKey !== "renegade-x:base";
  if (profileKey.startsWith("firestorm:")) return profileKey !== "firestorm:base";
  if (profileKey.startsWith("arma-3:")) return profileKey !== "arma-3:base";
  if (trialByProfile.has(profileKey)) return !enrolledRentalKeys.includes(profileKey);
  return isPendingDedicatedGame(profileKey.split(":", 1)[0]);
}

/** A base catalog row may represent a game with only an online edition for rent. */
export function rentalProfileAllowed(profileKey: string): boolean {
  return profileKey !== "re-volt-rvgl:base" && !isPendingDedicatedProfile(profileKey);
}
