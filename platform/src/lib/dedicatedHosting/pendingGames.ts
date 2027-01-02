import { frontierEnabled } from "@/lib/dedicatedHosting/frontierEnabled";
import { enrolledRentalKeys, trialByProfile } from "../gameHost/stagingGames";
import { catalogIntegrations } from "@/lib/integrations/overlay";

/** Games we intend to add to Dedicated Basic but cannot currently provision.
 * These are informational listings, never tier profiles or server choices. */
const planned = [
  {
    gameSlug: "freelancer",
    title: "Freelancer",
    requirement: "Direct IP parties can use a player’s server. Managed hosting needs a licensed FLServer installation, isolated character saves and a verified human player count.",
  },
  {
    gameSlug: "dayz",
    title: "DayZ",
    requirement: "Provide an authorized install of DayZ Server (Steam tool 223350), then verify startup, ports and player counts.",
  },
  {
    gameSlug: "swat-4-gold-edition",
    title: "SWAT 4 Gold Edition",
    requirement: "Supply the licensed Windows game files and dedicated executable. Verify the server configuration, mode limits and player query.",
  },
  {
    gameSlug: "mechwarrior-living-legends",
    title: "MechWarrior Living Legends",
    requirement: "Party hosting only. Two private 0.20.2 rooms passed player queries and port reuse. All 782 Windows files matched revision 26110801. Verify public reachability, customer isolation and rental permission before selling servers.",
  },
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
    requirement: "Erupe ZZ passed isolated startup, port reassignment, character restore and offline roster checks. Verify paid quest-file rights, the production network path and a compatible client before enabling rentals.",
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
    gameSlug: "return-to-castle-wolfenstein",
    title: "Return to Castle Wolfenstein",
    requirement: "Supply the pk3 files from the Main folder of an owned copy. Then stage an iortcw multiplayer server and verify its port, player query and saved settings.",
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

// A working parent server or a staging-only process does not qualify an edition.
export const pendingEditions: ReadonlyMap<string, string> = new Map([
  ["star-wars-dark-forces-remaster:co-op-edition", "Windows party hosts can run the dedicated co-op executable with their own Dark Forces data. Verify an isolated server, mission start, player counts and hosting permission before offering managed rentals."],
  ["grand-theft-auto-v:fivem", "Requires FXServer, a private Cfx.re server registration key, and confirmation of commercial hosting rights before offering rentals."],
  ["minecraft:java", "Java 26.4.1 passed two isolated worker tests, player counts, restart recovery, world restore and rollback. Provision production workers and verify public routing and hosting terms before rentals."],
  ["minecraft:bedrock", "Bedrock 1.26.70.3 passed private signaling, player count, restart and restore. Verify the production worker, outbound access, player allowlist and hosting terms before rentals."],
  ["arma-3:cold-war-rearmed-iii", "The mod prohibits commercial use. Keep rentals disabled without separate permission. Validate a private room with all six Workshop packages, matching keys and a separate mission. The base server check only covers unmodded Arma 3."],
]);

// Existing agent and legacy identifiers for pending catalog editions.
export const pendingRuntimeEditions: Readonly<Record<string, string>> = {
  "grand-theft-auto-v-legacy:fivem": "grand-theft-auto-v:fivem",
  "minecraft-java": "minecraft:java",
  "minecraft-bedrock": "minecraft:bedrock",
};

// A catalog tag on the parent describes the edition, not a separate base server.
export function isPendingEditionOnlyGame(slug: string) {
  return slug === "minecraft" || slug === "grand-theft-auto-v" || slug === "grand-theft-auto-v-legacy" ||
    slug === "star-wars-dark-forces-remaster";
}

export const PENDING_DEDICATED_GAMES = planned.filter(g => g.gameSlug !== "monster-hunter-frontier" || !frontierEnabled());

const requirements = new Map<string, string>(PENDING_DEDICATED_GAMES.map(game => [game.gameSlug, game.requirement]));

export function pendingGameRequirement(slug: string) {
  return catalogIntegrations(slug)?.dedicatedServerPending || requirements.get(slug) || null;
}

export function isPendingDedicatedGame(gameSlug: string): boolean {
  return Boolean(pendingGameRequirement(gameSlug));
}

export function isPendingDedicatedProfile(profileKey: string): boolean {
  if (pendingEditions.has(profileKey) || isPendingEditionOnlyGame(profileKey.split(":", 1)[0])) return true;
  if (profileKey.startsWith("monster-hunter-frontier:")) return profileKey !== "monster-hunter-frontier:base" || isPendingDedicatedGame("monster-hunter-frontier");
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
