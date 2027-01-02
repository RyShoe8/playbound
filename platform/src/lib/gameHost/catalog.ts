import { PARTY_ONLY_GAMES, isPartyOnlyGame } from "./partyOnlyGames";
import type { InstallProgress } from "./client";
import { trialBySlug, trialFor } from "./stagingGames";
import { recipePlayerLimit } from "./playerLimits";
import { catalogIntegrations } from "@/lib/integrations/overlay";
/**
 * Games that cannot reliably host from a home PC (inbound UDP / CGNAT).
 * PlayBound starts a dedicated process on the public VPS instead.
 *
 * Keep this list in sync with platform/game-host/recipes.js.
 */

export const HOSTED_STATUSES = ["none", "pending", "ready", "failed", "release-pending"] as const;
export type HostedStatus = (typeof HOSTED_STATUSES)[number];

export type HostableGame = {
  slug: string;
  title: string;
  /** Default listen port; the agent may assign another in the same range. */
  defaultPort: number;
  portEnd: number;
  protocol: "udp" | "tcp" | "both";
};

export const HOSTABLE_GAMES: Record<string, HostableGame> = {
  "arma-cold-war-assault-remastered": { slug: "arma-cold-war-assault-remastered", title: "ARMA: Cold War Assault Remastered", defaultPort: 1985, portEnd: 2005, protocol: "udp" },
  "deus-ex-goty-edition": {
    slug: "deus-ex-goty-edition",
    title: "Deus Ex: HX Co-op",
    defaultPort: 7790,
    portEnd: 7850,
    protocol: "udp",
  },
  morrowind: {
    slug: "morrowind",
    title: "TES3MP",
    defaultPort: 25565,
    portEnd: 25585,
    protocol: "udp",
  },
  openra: {
    slug: "openra",
    title: "OpenRA",
    defaultPort: 1234,
    portEnd: 1250,
    /*
     * TCP. OpenRA's server is a TcpListener and clients connect to it over TCP;
     * the only UDP it speaks is the LAN discovery beacon, which is meaningless
     * on a public host. This said "udp", so the firewall opened UDP and dropped
     * every client's TCP handshake — the server came up fine and joining always
     * failed.
     */
    protocol: "tcp",
  },
  openttd: {
    slug: "openttd",
    title: "OpenTTD",
    defaultPort: 3979,
    portEnd: 3999,
    protocol: "both",
  },
  luanti: {
    slug: "luanti",
    title: "Luanti",
    defaultPort: 30000,
    portEnd: 30020,
    protocol: "udp",
  },
  mindustry: {
    slug: "mindustry",
    title: "Mindustry",
    defaultPort: 6567,
    portEnd: 6587,
    protocol: "both",
  },
  "medal-of-honor-allied-assault": {
    slug: "medal-of-honor-allied-assault",
    title: "Medal of Honor: Allied Assault / OpenMOHAA",
    defaultPort: 12203,
    portEnd: 12222,
    protocol: "udp",
  },
  /*
   * TCP: the client connects over WebSocket, so the listener is TCP even
   * though the adapter previously claimed UDP. 27032 is the game server port
   * from the project's protocol.md; 27033-27035 are the registry, lobby and
   * map-editor services, so the room range starts above them to avoid
   * colliding with anything the server itself might bind.
   */
  "sonic-robo-blast-2-kart": {
    slug: "sonic-robo-blast-2-kart",
    title: "Sonic Robo Blast 2 Kart",
    defaultPort: 5029,
    portEnd: 5049,
    protocol: "udp",
  },
  "hurry-curry": {
    slug: "hurry-curry",
    title: "Hurry Curry!",
    defaultPort: 27032,
    portEnd: 27052,
    protocol: "tcp",
  },
  ysoccer: {
    slug: "ysoccer",
    title: "YSoccer",
    defaultPort: 24500,
    portEnd: 24520,
    protocol: "both",
  },
  hedgewars: {
    slug: "hedgewars",
    title: "Hedgewars",
    defaultPort: 46631,
    portEnd: 46650,
    protocol: "both",
  },
  "warzone-2100": {
    slug: "warzone-2100",
    title: "Warzone 2100",
    defaultPort: 2100,
    portEnd: 2120,
    protocol: "both",
  },
  freeciv: {
    slug: "freeciv",
    title: "Freeciv",
    defaultPort: 5556,
    portEnd: 5576,
    protocol: "tcp",
  },
  bzflag: {
    slug: "bzflag",
    title: "BZFlag",
    defaultPort: 5155,
    portEnd: 5174,
    protocol: "both",
  },
  teeworlds: {
    slug: "teeworlds",
    title: "Teeworlds",
    defaultPort: 8303,
    portEnd: 8323,
    protocol: "udp",
  },
  /*
   * UDP, and only UDP: the native client speaks UDP on this port and the
   * project's own server guide recommends 8412. 9000 is its *web* client's
   * WebRTC port, which a PlayBound room does not need — every player reaching a
   * hosted room comes through the launcher with a native client — so the
   * firewall stays narrow rather than opening a range nothing uses.
   */
  hypersomnia: {
    slug: "hypersomnia",
    title: "Hypersomnia",
    defaultPort: 8412,
    portEnd: 8432,
    protocol: "udp",
  },
  supertuxkart: {
    slug: "supertuxkart",
    title: "SuperTuxKart",
    defaultPort: 2759,
    portEnd: 2779,
    protocol: "both",
  },
  xonotic: {
    slug: "xonotic",
    title: "Xonotic",
    defaultPort: 26000,
    portEnd: 26020,
    protocol: "udp",
  },
  "star-wars-jedi-knight-ii": { slug:"star-wars-jedi-knight-ii", title:"Jedi Outcast / JK2MV", defaultPort:28070, portEnd:28089, protocol:"udp" },
  openarena: {
    slug: "openarena",
    title: "OpenArena",
    defaultPort: 27960,
    portEnd: 27980,
    protocol: "udp",
  },
  triplea: {
    slug: "triplea",
    title: "TripleA",
    defaultPort: 3303,
    portEnd: 3323,
    protocol: "tcp",
  },
  "0ad": {
    slug: "0ad",
    title: "0 A.D.",
    defaultPort: 20595,
    portEnd: 20595,
    protocol: "udp",
  },
  bombsquad: {
    slug: "bombsquad",
    title: "BombSquad",
    defaultPort: 43210,
    portEnd: 43230,
    protocol: "udp",
  },
  /*
   * Each room binds UDP port and port+1 (game + info). catalog defaultPort is
   * the game port; recipes.js uses portStride: 2 so rooms do not steal each
   * other's info ports.
   */
  assaultcube: {
    slug: "assaultcube",
    title: "AssaultCube",
    defaultPort: 28763,
    portEnd: 28782,
    protocol: "udp",
  },
  "wolfenstein-enemy-territory": {
    slug: "wolfenstein-enemy-territory",
    title: "Wolfenstein: Enemy Territory",
    /*
     * Below OpenArena's 27960–27980 range so party rooms do not collide when
     * both idTech titles are hosted on the same VPS.
     */
    defaultPort: 27950,
    portEnd: 27959,
    protocol: "udp",
  },
  "team-fortress-2": {
    slug: "team-fortress-2",
    title: "Team Fortress 2",
    defaultPort: 27015,
    portEnd: 27025,
    protocol: "udp",
  },
  "counter-strike-2": {
    slug: "counter-strike-2",
    title: "Counter-Strike 2",
    defaultPort: 27030,
    portEnd: 27040,
    protocol: "udp",
  },
  unvanquished: {
    slug: "unvanquished",
    title: "Unvanquished",
    defaultPort: 27965,
    portEnd: 27975,
    protocol: "udp",
  },
  "battle-for-wesnoth": {
    slug: "battle-for-wesnoth",
    title: "The Battle for Wesnoth",
    defaultPort: 15000,
    portEnd: 15020,
    protocol: "tcp",
  },
  veloren: {
    slug: "veloren",
    title: "Veloren",
    defaultPort: 14004,
    portEnd: 14023, // Paired range. Even ports host games, odd ports stay on loopback.
    protocol: "both",
  },
  freedoom: {
    slug: "freedoom",
    title: "Freedoom + Zandronum",
    defaultPort: 10666,
    portEnd: 10686,
    protocol: "udp",
  },
  "space-station-14": {
    slug: "space-station-14",
    title: "Space Station 14",
    defaultPort: 1212,
    portEnd: 1222,
    protocol: "both",
  },
  /*
   * Zero-K is deliberately absent.
   *
   * It was listed here with a recipe that passed `--port` and `--headless` to
   * spring-dedicated, and every room failed with "unknown command line flag" —
   * the engine's dedicated server takes a start script file, and the port
   * lives inside that script as HostPort. Writing one would not have helped:
   * the script has to name the exact game archive and map, no Zero-K content
   * is staged for this recipe, and a client has no way to reach a relay
   * room built that way.
   *
   * None of which is a gap, because Zero-K's multiplayer is its lobby. The
   * official adapter guides a group to Host Game or joins an existing battle
   * through the game's own lobby. A
   * PlayBound-provisioned room is the wrong answer to a question the game
   * answers itself.
   */
  flightgear: {
    slug: "flightgear",
    title: "FlightGear",
    defaultPort: 5000,
    portEnd: 5010,
    protocol: "both",
  },
  openhv: {
    slug: "openhv",
    title: "OpenHV",
    defaultPort: 1255,
    portEnd: 1270,
    protocol: "tcp",
  },
  "earth-2140-trilogy": {
    slug: "earth-2140-trilogy",
    title: "Earth 2140 Trilogy (OpenE2140)",
    defaultPort: 1275,
    portEnd: 1290,
    protocol: "tcp",
  },
  "re-volt-rvgl": {
    slug: "re-volt-rvgl",
    title: "Re-Volt (RVGL)",
    defaultPort: 2310,
    portEnd: 2330,
    protocol: "udp",
  },
};

/**
 * Catalog slugs that differ from the slug the VPS knows the game by.
 */
export const HOSTABLE_SLUG_ALIASES: Record<string, string> = {
  tes3mp: "morrowind",
  "0-ad": "0ad",
  openmohaa: "medal-of-honor-allied-assault",
  etlegacy: "wolfenstein-enemy-territory",
  tf2: "team-fortress-2",
  cs2: "counter-strike-2",
  counterstrike2: "counter-strike-2",
  csgo: "counter-strike-2",
  wesnoth: "battle-for-wesnoth",
  doom: "freedoom",
  ss14: "space-station-14",
  opene2140: "earth-2140-trilogy",
  rvgl: "re-volt-rvgl",
  revolt: "re-volt-rvgl",
};

/**
 * Additional dedicated recipes. Deliberately NOT in HOSTABLE_GAMES: that list
 * also switches on party hosting. Community Hosting can opt into any published,
 * VPS-ready recipe from the agent; it does not rotate one merely because it is
 * listed here. A reviewed subset is separately offered to parties through
 * PARTY_DEDICATED_GAMES. Some installed recipes need per-room credentials.
 * Ports must match the agent's dedicatedRecipes.js; a test checks them.
 *
 * Slugs are the catalog slugs — confirm them in /admin before enabling a game.
 */
export const DEDICATED_ONLY_GAMES: Record<string, HostableGame> = {
  "monster-hunter-frontier": { slug: "monster-hunter-frontier", title: "Monster Hunter Frontier", defaultPort: 28611, portEnd: 28622, protocol: "tcp" },
  "renegade-x": { slug: "renegade-x", title: "Renegade X", defaultPort: 28500, portEnd: 28508, protocol: "udp" },
  // Party hosting only. Customer runtimes remain blocked by pendingGames and the agent.
  "mechwarrior-living-legends": { slug: "mechwarrior-living-legends", title: "MechWarrior: Living Legends", defaultPort: 28560, portEnd: 28569, protocol: "udp" },
  firestorm: { slug: "firestorm", title: "Firestorm", defaultPort: 28520, portEnd: 28549, protocol: "udp" },
  "arma-3": { slug: "arma-3", title: "Arma 3", defaultPort: 2402, portEnd: 2425, protocol: "udp" },
  "aneurism-iv": { slug: "aneurism-iv", title: "ANEURISM IV", defaultPort: 27700, portEnd: 27715, protocol: "udp" },
  "rust": { slug: "rust", title: "Rust", defaultPort: 32950, portEnd: 32967, protocol: "udp" },
  "7-days-to-die": { slug: "7-days-to-die", title: "7 Days to Die", defaultPort: 32500, portEnd: 32519, protocol: "udp" },
  "project-zomboid": { slug: "project-zomboid", title: "Project Zomboid", defaultPort: 32801, portEnd: 32820, protocol: "udp" },
  "satisfactory": { slug: "satisfactory", title: "Satisfactory", defaultPort: 32777, portEnd: 32796, protocol: "udp" },
  "palworld": { slug: "palworld", title: "Palworld", defaultPort: 33010, portEnd: 33027, protocol: "udp" },
  "ark-survival-evolved": { slug: "ark-survival-evolved", title: "ARK: Survival Evolved", defaultPort: 32970, portEnd: 32990, protocol: "udp" },
  "ark-survival-ascended": { slug: "ark-survival-ascended", title: "ARK: Survival Ascended", defaultPort: 33100, portEnd: 33117, protocol: "udp" },
  "enshrouded": { slug: "enshrouded", title: "Enshrouded", defaultPort: 33130, portEnd: 33145, protocol: "udp" },
  valheim: { slug: "valheim", title: "Valheim", defaultPort: 32456, portEnd: 32485, protocol: "udp" },
  "openspades": { slug: "openspades", title: "OpenSpades", defaultPort: 32887, portEnd: 32905, protocol: "udp" },
  "unreal-tournament": { slug: "unreal-tournament", title: "Unreal Tournament (1999)", defaultPort: 27770, portEnd: 27789, protocol: "udp" },
  "fistful-of-frags": { slug: "fistful-of-frags", title: "Fistful of Frags", defaultPort: 27650, portEnd: 27659, protocol: "udp" },
  "no-more-room-in-hell": { slug: "no-more-room-in-hell", title: "No More Room in Hell", defaultPort: 27660, portEnd: 27669, protocol: "udp" },
  "red-eclipse": { slug: "red-eclipse", title: "Red Eclipse", defaultPort: 28801, portEnd: 28839, protocol: "udp" },
  "battlefield-1943-reborn": { slug: "battlefield-1943-reborn", title: "Battlefield 1943 Reborn", defaultPort: 18300, portEnd: 18319, protocol: "udp" },
  "quake-ii-original": { slug: "quake-ii-original", title: "Quake II (Original)", defaultPort: 27981, portEnd: 27999, protocol: "udp" },
  "open-fortress": { slug: "open-fortress", title: "Open Fortress", defaultPort: 27150, portEnd: 27169, protocol: "udp" },
  "battlefield-1942-anthology": { slug: "battlefield-1942-anthology", title: "Battlefield 1942 Anthology", defaultPort: 14567, portEnd: 14586, protocol: "udp" },
  "soldier-of-fortune-platinum-edition": { slug: "soldier-of-fortune-platinum-edition", title: "Soldier of Fortune: Platinum Edition", defaultPort: 28910, portEnd: 28949, protocol: "udp" },
  "counter-strike-source": { slug: "counter-strike-source", title: "Counter-Strike: Source", defaultPort: 27060, portEnd: 27070, protocol: "udp" },
  "goldeneye-source": { slug: "goldeneye-source", title: "GoldenEye: Source", defaultPort: 27120, portEnd: 27139, protocol: "udp" },
  terraria: { slug: "terraria", title: "Terraria", defaultPort: 7870, portEnd: 7890, protocol: "tcp" },
  unturned: { slug: "unturned", title: "Unturned", defaultPort: 27075, portEnd: 27099, protocol: "udp" },
  "rimworld-together": { slug: "rimworld-together", title: "RimWorld Together", defaultPort: 25590, portEnd: 25610, protocol: "tcp" },
  "core-keeper": { slug: "core-keeper", title: "Core Keeper", defaultPort: 1300, portEnd: 1320, protocol: "udp" },
  "vintage-story": { slug: "vintage-story", title: "Vintage Story", defaultPort: 42420, portEnd: 42440, protocol: "both" },
  factorio: { slug: "factorio", title: "Factorio", defaultPort: 34197, portEnd: 34217, protocol: "udp" },
  necesse: { slug: "necesse", title: "Necesse", defaultPort: 14160, portEnd: 14180, protocol: "udp" },
  "dont-starve-together": { slug: "dont-starve-together", title: "Don't Starve Together", defaultPort: 11020, portEnd: 11041, protocol: "udp" },
  barotrauma: { slug: "barotrauma", title: "Barotrauma", defaultPort: 27220, portEnd: 27239, protocol: "udp" },
  trackmania: { slug: "trackmania", title: "Trackmania", defaultPort: 23520, portEnd: 23539, protocol: "both" },
  ...Object.fromEntries(Object.entries(PARTY_ONLY_GAMES).map(([slug, game]) =>
    [slug, { slug, title: game.title, defaultPort: game.port, portEnd: game.portEnd, protocol: game.protocol ?? ("udp" as const) }])),
};

/** Dedicated recipes offered to parties, without enrolling them in community rotation. */
export const PARTY_DEDICATED_GAMES: Record<string, HostableGame> = Object.fromEntries(
  [
    "counter-strike-source", "terraria", "core-keeper", "vintage-story",
    "factorio", "necesse", "barotrauma", "unturned",
    "mechwarrior-living-legends", "rimworld-together", "trackmania", "open-fortress", "soldier-of-fortune-platinum-edition", "quake-ii-original", "battlefield-1943-reborn", "firestorm",
    // Don't Starve Together needs the owner's Klei token, so PlayBound cannot start a party room for it.
    ...Object.keys(PARTY_ONLY_GAMES),
  ].map((slug) => [slug, DEDICATED_ONLY_GAMES[slug]])
);

/** Party rooms use the admin's server cap, bounded by a game's fixed limit. */
export function partyDedicatedPlayerLimit(slug: string, configured: number): number {
  const safeConfigured = Number.isInteger(configured) ? Math.max(2, Math.min(64, configured)) : 16;
  return Math.min(safeConfigured, recipePlayerLimit(slug));
}

export const HOSTABLE_SLUGS = Object.keys(HOSTABLE_GAMES);

export function isHostableGame(slug: string | null | undefined): boolean {
  return Boolean(slug && getHostableGame(slug));
}

/** A catalog `integrations.dedicatedServer` block as a hostable game. Catalog wins. */
function catalogHostable(slug: string): HostableGame | null {
  const cfg = catalogIntegrations(slug)?.dedicatedServer;
  if (!cfg) return null;
  return { slug, title: cfg.title ?? HOSTABLE_GAMES[slug]?.title ?? slug, defaultPort: cfg.port, portEnd: cfg.portEnd, protocol: cfg.protocol };
}

export function getHostableGame(slug: string): HostableGame | null {
  if (!slug) return null;
  const fromCatalog = catalogHostable(slug);
  if (fromCatalog) return fromCatalog;
  const direct = HOSTABLE_GAMES[slug] || PARTY_DEDICATED_GAMES[slug];
  if (direct) return direct;
  const aliased = HOSTABLE_SLUG_ALIASES[slug];
  return aliased ? HOSTABLE_GAMES[aliased] || null : null;
}

/** A few server recipes belong to a multiplayer edition, not its single-player parent. */
export function getPartyHostableGame(gameSlug: string, editionSlug?: string | null): HostableGame | null {
  if (trialFor(gameSlug, editionSlug) || trialBySlug.has(gameSlug)) return null;
  if ((gameSlug === "mechwarrior-living-legends" || gameSlug === "firestorm" || isPartyOnlyGame(gameSlug)) &&
      editionSlug && !["official", "base"].includes(editionSlug)) return null;
  // These clients need separate server builds. Never allocate the stock
  // OpenTTD or Space Station 14 recipe for a party on a fork.
  if ((gameSlug === "openttd" && editionSlug === "jgrpp") ||
      (gameSlug === "space-station-14" && editionSlug === "frontier-station")) return null;
  if (gameSlug === "arma-3") {
    if (editionSlug && !["official", "base", "cold-war-rearmed-iii"].includes(editionSlug)) return null;
    if (process.env.PLAYBOUND_ARMA3_STAGING === "1") {
      return { slug: gameSlug, title: "Arma 3", defaultPort: 2402, portEnd: 2425, protocol: "udp" };
    }
  }
  if (gameSlug === "star-wars-jedi-knight-ii" && editionSlug && !["base","official","jk2mv"].includes(editionSlug)) return null;
  if (gameSlug === "battlefield-1943") return editionSlug === "reborn" ? getHostableGame("battlefield-1943-reborn") : null;
  if (gameSlug === "quake-ii-enhanced") return editionSlug === "original" ? getHostableGame("quake-ii-original") : null;
  if (gameSlug === "arma-cold-war-assault-remastered" && editionSlug && !["official", "base", "fdfmod", "csla-ii"].includes(editionSlug)) return null;
  // Old parties omitted the default edition. That remains Zandronum, not a
  // standalone Freedoom server or a compatible host for every Doom engine.
  if ((gameSlug === "freedoom" || gameSlug === "doom") && editionSlug && editionSlug !== "zandronum") return null;
  if (gameSlug === "team-fortress-2" && editionSlug === "open-fortress") return getHostableGame("open-fortress");
  if (gameSlug === "rimworld") {
    return editionSlug === "rimworld-together" ? getHostableGame("rimworld-together") : null;
  }
  if (gameSlug === "deus-ex-goty-edition" && editionSlug !== "hx-coop" && editionSlug !== "playbound-hx-coop") return null;
  // The original Platinum 1.07f client and openMERC each get their own server
  // (Wine-hosted SoF.exe or openMerc-ded); they cannot join each other.
  if (gameSlug === "soldier-of-fortune-platinum-edition" && editionSlug && !["openmerc", "official", "base"].includes(editionSlug)) return null;
  return getHostableGame(gameSlug);
}

/** Same dedicated capability for Integration Status and community rotation.
 * Party hosting deliberately covers a smaller set of installations. */
export function dedicatedIntegration(gameSlug: string, editionSlug?: string | null) {
  return getPartyHostableGame(gameSlug, editionSlug) ??
    (Object.hasOwn(DEDICATED_ONLY_GAMES, gameSlug) ? DEDICATED_ONLY_GAMES[gameSlug] : null);
}

export type PartyHostedPayload = {
  enabled: boolean;
  /** False when this deployment has no game-host credentials — rooms will never start. */
  configured?: boolean;
  status: HostedStatus;
  host: string | null;
  port: number | null;
  name: string | null;
  error: string | null;
  roomCode?: string | null;
  install?: InstallProgress;
  /** What the player still does in-game once Connect has joined them to the server. */
  steps?: string[];
};

export function emptyHostedPayload(slug: string): PartyHostedPayload {
  return {
    enabled: isHostableGame(slug),
    status: "none",
    host: null,
    port: null,
    name: null,
    error: null,
    roomCode: null,
  };
}
