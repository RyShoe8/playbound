import { provisionableMaster, inventoryProbe, volumeRevision } from "./provisionPrivateMaster.js";
/**
 * How to spawn a dedicated process for each hostable game.
 * Keep slugs in sync with platform/src/lib/gameHost/catalog.ts.
 *
 * Each recipe:
 *   portStart / portEnd — exclusive range for this game
 *   binaries — first existing path wins
 *   args(port, ctx) — argv after the binary
 *   stdin — optional string written after spawn (Mindustry)
 */

import { coldMaster, coldLayout, masterReceipt, statRevision, verifiedRevision } from "./coldMasterCache.js";
import { createDedicatedRecipes } from "./dedicatedRecipes.js";
import { firestormRoom, managedRecipes } from "./managedRooms.js";
import { isPartyRental, withRentals } from "./partyRentals.js";
import { withFirestormParties } from "./firestormRuntime.js";
import { MWLL_DEFAULT_SETTINGS, mwllRecipe } from "./mwllRuntime.js";
import { partyDefaultSettings, partyGameRecipes, partySettingTypes } from "./partyGames.js";
import { tournamentRecipe } from "./ut99.js";
import { openSpadesRecipe } from "./openSpades.js";
import { frontierRecipe } from "./frontier.js";
import { outcastRecipe } from "./jediOutcast.js";
import { ruleProfiles } from "./roomRules.js";
import { sourceRecipes } from "./sourceRooms.js";
import { catalogTrials, catalogTrialsEnabled, managedTrialEnabled } from "./catalogTrials.js";
import { createArma3Recipe } from "./arma3.js";
import { createCwrRecipe } from "./armaCwr.js";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { verifyEtLegacyReady } from "./etLegacyInstall.js";
import { HX_BASE, hxReady, hxRoomDir, prepareHxRoom } from "./deusExHx.js";
import { spaceStation14Paths, prepareSpaceStation14Data } from "./spaceStation14Runtime.js";

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rimworldDifficulty = require("./rimworldDifficulty.json");
const { injectPlayboundAdmin } = require("./tes3mp/injectPlayboundAdmin.cjs");

const GAMES_ROOT = process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games";
const HOST_ROOT = path.dirname(GAMES_ROOT);
const HOST_HOME = process.env.HOME || "/var/lib/playbound-host";
const ET_HOME_ROOT = process.env.GAME_HOST_ET_HOME || "/var/lib/playbound-host/et";
const WZ_CONFIG_DIR = path.join(HOST_HOME, "warzone");
const WZ_AUTOHOST_DIR = path.join(WZ_CONFIG_DIR, "autohost");
const TEEWORLDS_CONFIG_DIR = path.join(HOST_HOME, "teeworlds");
const HYPERSOMNIA_APPDATA_ROOT = path.join(HOST_HOME, "hypersomnia");
const TES3MP_CONFIG_DIR = path.join(HOST_HOME, "tes3mp");

/** Per-server home for paid Dedicated Hosting servers, kept apart from the
 * shared community HOST_HOME. Same pb-<id> convention as dedicatedDataBackups.js. */
function customerHomeDir(dirName, ctx) {
  const id = String(ctx?.partyId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(-24);
  const home = path.join(HOST_HOME, dirName, `pb-${id}`);
  if((ctx?.identityProfile==="triplea-unix-v1"&&dirName==="triplea-servers")||(ctx?.identityProfile==="veloren-unix-v1"&&dirName==="veloren-servers"))return home;
  if(ctx?.identityProfile!=="warzone-2100-unix-v1")fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  return home;
}

/** Customer worlds live inside their isolated home so dedicatedDataBackups.js
 * can snapshot exactly one server's data; community worlds stay shared. */
function luantiWorldDir(ctx) {
  return ctx.customerOwned
    ? path.join(customerHomeDir("luanti-servers", ctx), "world")
    : path.join(HOST_HOME, "luanti-worlds", `pb-${ctx.partyId.slice(-8)}`);
}

/**
 * Freeciv has no player-limit flag. Its `maxplayers` server setting is the
 * cap (a join is refused once the pregame is full), and a `--read` startup
 * script is how a setting is applied before the first connection. Customer
 * servers keep script and saves inside their isolated home.
 */
function freecivRoomDir(ctx) {
  if(ctx?.identityProfile==="freeciv-unix-v1")return path.join(HOST_HOME,"freeciv-servers",`pb-${ctx.partyId}`);
  return ctx.customerOwned ? customerHomeDir("freeciv-servers", ctx) : path.join(HOST_HOME, "freeciv-rooms");
}
function freecivScriptPath(ctx) {
  const id = String(ctx.partyId || "room").replace(/[^a-zA-Z0-9_-]/g, "").slice(-24);
  return path.join(freecivRoomDir(ctx), `pb-${id}.serv`);
}
function freecivSavesDir(ctx) {
  return path.join(freecivRoomDir(ctx), "saves");
}

/** spawnEnv for engines that only read HOME/XDG_*: isolated for customers. */
function isolatedHomeEnv(dirName) {
  return (_port, ctx) => {
    if (!ctx?.customerOwned) return { HOME: HOST_HOME };
    const home = customerHomeDir(dirName, ctx);
    return { HOME: home, XDG_DATA_HOME: home, XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home, XDG_STATE_HOME: home };
  };
}

function teeworldsConfigPath(ctx) {
  const party = String(ctx.partyId || "default").replace(/[^a-zA-Z0-9_-]/g, "").slice(-24);
  return path.join(TEEWORLDS_CONFIG_DIR, `pb-${party || "default"}.cfg`);
}

function teeworldsServerName(name) {
  return String(name || "PlayBound Teeworlds")
    // Console config is one command per line. Keep party names from becoming
    // command separators or control characters in that file.
    .replace(/[\x00-\x1f\x7f\";\\]+/g, " ")
    .trim()
    .slice(0, 40);
}

/**
 * One appdata directory per party, so concurrent rooms cannot share config.
 *
 * Hypersomnia keeps `user/conf.d/`, `user/runtime_prefs.json`, `cache` and
 * `logs` under a single appdata root, and it *writes* runtime_prefs.json while
 * running — the current arena and anything changed through RCON land there, and
 * that file overrides conf.d on the next start. Two rooms sharing one root
 * would therefore edit each other's state, so each gets its own via
 * `--appdata-dir`.
 */
function hypersomniaAppdataDir(ctx) {
  const party = String(ctx.partyId || "default")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(-24);
  return path.join(HYPERSOMNIA_APPDATA_ROOT, `pb-${party || "default"}`);
}

function hypersomniaServerName(name) {
  return String(name || "PlayBound Party")
    // JSON tolerates more than this, but the name is also shown on the
    // project's public server list and in Discord webhooks; strip control
    // characters rather than trusting every consumer to escape them.
    .replace(/[\x00-\x1f\x7f]+/g, " ")
    .trim()
    .slice(0, 40);
}

function warzoneAutohostId(ctx) {
  const raw = String(ctx.partyId || "default")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(-16);
  return raw ? `pb-${raw}` : "pb-default";
}

/**
 * Warzone's autohost settings, as PlayBound declares them.
 *
 * These were inline literals in the challenge object below, which meant the
 * party leader hosting the room could not reach any of them and no UI could
 * know they existed. They are declared again, with labels and bounds, in
 * platform/src/lib/serverControl/settings.ts — the agent is a separate
 * deployable and cannot import the platform's TypeScript — and that file's
 * test reads this object out of this source to prove the two have not
 * drifted. Change one, change the other, or that test fails.
 *
 * Values only. `name` comes from the party, and `spectatorHost`, `blindMode`
 * and the `locked` block are not settings anyone is being offered.
 */
export const WARZONE_DEFAULT_SETTINGS = {
  map: "Sk-Mountain",
  maxPlayers: 8,
  techLevel: 1,
  bases: 2,
  powerLevel: 1,
  alliances: 0,
  scavengers: 0,
  openSpectatorSlots: 4,
};

/**
 * Teeworlds defaults. Kept in sync with platform/src/lib/serverControl/settings.ts.
 */
export const TEEWORLDS_DEFAULT_SETTINGS = {
  sv_map: "dm1",
  sv_gametype: "dm",
  sv_max_clients: 16,
  sv_scorelimit: 20,
  sv_timelimit: 10,
  sv_spectator_slots: 0,
};

/**
 * Enemy Territory's settings that can only be delivered at spawn.
 *
 * `sv_maxclients` is latched in the Quake 3 engine — rcon accepts a new value
 * and the running server ignores it until it restarts — so it is the one ET
 * setting that has to come through here rather than over the live channel.
 * Everything else ET declares is an rcon cvar and never touches this file.
 *
 * There is deliberately no default: absent means "do not pass the argument",
 * which is what keeps an untouched room byte-identical to what shipped.
 */
const ET_STARTUP_SETTING_KEYS = ["sv_maxclients"];

function etStartupSettings(settings) {
  const out = {};
  if (!settings || typeof settings !== "object") return out;
  for (const key of ET_STARTUP_SETTING_KEYS) {
    const value = settings[key];
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

/** Games with spawn-time defaults of their own. */
const RECIPE_DEFAULT_SETTINGS = {
  "fistful-of-frags": { map: "fof_depot", maxPlayers: 20, mp_timelimit: 0 },
  "no-more-room-in-hell": { map: "nmo_broadway", maxPlayers: 8, mp_timelimit: 0 },
  "unreal-tournament": { map: "DM-Deck16][", maxPlayers: 12 },
  "rust": { maxPlayers: 12 },
  "7-days-to-die": { maxPlayers: 8 },
  "project-zomboid": { maxPlayers: 8 },
  "satisfactory": { maxPlayers: 8 },
  "palworld": { maxPlayers: 8 },
  "ark-survival-evolved": { maxPlayers: 8 },
  "ark-survival-ascended": { maxPlayers: 8 },
  "enshrouded": { maxPlayers: 8 },
  valheim: { maxPlayers: 10 },
  "tf2-classified": { map: "ctf_2fort", maxPlayers: 8, mp_timelimit: 0 },
  "alien-swarm-reactive-drop": { map: "lobby", maxPlayers: 8, mp_timelimit: 0 },
  "monster-hunter-frontier": {maxPlayers:8},
  "renegade-x": {maxPlayers:8, map:"CNC-Canyon"},
  firestorm: {maxPlayers:16, map:"CQ-Rift"},
  "mechwarrior-living-legends": MWLL_DEFAULT_SETTINGS, ...partyDefaultSettings,
  "unfortunate-spacemen": { maxPlayers: 8 },
  ddnet: {map:"Tutorial", maxPlayers:8}, openrct2:{maxPlayers:8},
  openspades: { map: "classicgen", gameMode: "ctf", maxPlayers: 16 },
  "arma-3": {},
  "warzone-2100": WARZONE_DEFAULT_SETTINGS,
  teeworlds: TEEWORLDS_DEFAULT_SETTINGS,
};

function typesOf(values) {
  const types = {};
  for (const [key, value] of Object.entries(values)) types[key] = typeof value;
  return types;
}

/**
 * The spawn-time settings each recipe understands, and the type each must be.
 *
 * Only settings a room is *started* with belong here. ET's map and game mode
 * are delivered over rcon to a running server and never reach this file, which
 * is why its list is one key long despite the game declaring five settings.
 */
const RECIPE_SETTING_TYPES = {
  "minecraft-java":{gamemode:"string",difficulty:"string",allowedPlayers:"string",pvp:"boolean","spawn-monsters":"boolean",maxPlayers:"number"},
  "minecraft-bedrock":{gamemode:"string",difficulty:"string",allowedPlayers:"string",maxPlayers:"number"},
  "fistful-of-frags": { maxPlayers: "number", map: "string", mp_timelimit: "number" },
  "no-more-room-in-hell": { maxPlayers: "number", map: "string", mp_timelimit: "number" },
  "unreal-tournament": { map: "string", maxPlayers: "number" },
  "rust": { maxPlayers: "number" },
  "7-days-to-die": { maxPlayers: "number" },
  "project-zomboid": { maxPlayers: "number", skillRecoveryJournal: "boolean" },
  "satisfactory": { maxPlayers: "number" },
  "palworld": { maxPlayers: "number" },
  "ark-survival-evolved": { maxPlayers: "number" },
  "ark-survival-ascended": { maxPlayers: "number" },
  "enshrouded": { maxPlayers: "number" },
  valheim: { maxPlayers: "number" },
  "tf2-classified": { map: "string", maxPlayers: "number", mp_timelimit: "number" },
  "alien-swarm-reactive-drop": { map: "string", maxPlayers: "number", mp_timelimit: "number" },
  "monster-hunter-frontier": {maxPlayers:"number"},
  "renegade-x": {maxPlayers:"number",map:"string"},
  firestorm: {maxPlayers:"number",map:"string"},
  "mechwarrior-living-legends": typesOf(MWLL_DEFAULT_SETTINGS), ...partySettingTypes,
  "unfortunate-spacemen": { maxPlayers: "number" },
  ddnet: {map:"string", maxPlayers:"number"}, openrct2:{maxPlayers:"number"},
  openspades: { map: "string", gameMode: "string", maxPlayers: "number" },
  "arma-3": { maxPlayers: "number", password: "string", mission: "string" },
  "arma-cold-war-assault-remastered": { maxPlayers: "number", mission: "string", difficulty: "string", password: "string", voiceOverNet: "boolean", votePercent: "number", voteMissionPlayers: "number" },
  "battlefield-1942-anthology": { map: "string", gameMode: "string", botSkill: "number" },
  "counter-strike-2": { maxPlayers: "number" },
  hypersomnia: { maxPlayers: "number" },
  luanti: { maxPlayers: "number" },
  morrowind: { gameMode: "string", hostname: "string", maximumPlayers: "number", password: "string" },
  "warzone-2100": typesOf(WARZONE_DEFAULT_SETTINGS),
  teeworlds: typesOf(TEEWORLDS_DEFAULT_SETTINGS),
  "wolfenstein-enemy-territory": { sv_maxclients: "number" },
  "star-wars-jedi-knight-ii": { map:"string", maxPlayers:"number", sv_maxclients:"number", g_gametype:"number", fraglimit:"number", timelimit:"number", capturelimit:"number", g_friendlyFire:"boolean" },
  openarena: { sv_maxclients: "number" },
  supertuxkart: { mode: "number", difficulty: "number", "max-players": "number" },
  "space-station-14": { "game.soft_max_players": "number", "game.lobbyenabled": "boolean" },
  freedoom: {
    gameMode: "string",
    difficulty: "number",
    sv_maxplayers: "number",
    sv_maxclients: "number",
    fraglimit: "number",
    timelimit: "number",
  },
};

// A managed room uses one fleet-wide key, translated into each engine's own
RECIPE_SETTING_TYPES["rimworld-together"] = {
  description: "string", discordUrl: "string", useClientSave: "boolean",
  displayChat: "boolean", automaticBackups: "boolean", backupIntervalHours: "number", backupCount: "number",
  messageOfTheDay: "string", loginNotifications: "boolean", disconnectNotifications: "boolean",
  allowAllMods: "boolean", enforceModSettings: "boolean", storyteller: "string",
};
for(const [slug,fields] of Object.entries(ruleProfiles)){
  RECIPE_SETTING_TYPES[slug]??={maxPlayers:"number"};
  for(const field of fields) RECIPE_SETTING_TYPES[slug][field.key]=field.pattern?"string":typeof field.options[0].value;
}
RECIPE_SETTING_TYPES.unturned = { map: "string", pve: "boolean", perspective: "string", cheats: "boolean" };
RECIPE_SETTING_TYPES["aneurism-iv"] = {maxPlayers:"number",map:"string"};
RECIPE_SETTING_TYPES["soldier-of-fortune-platinum-edition"] = { map: "string" };
RECIPE_SETTING_TYPES["quake-ii-original"] = { map: "string", fraglimit: "number", timelimit: "number" };
RECIPE_SETTING_TYPES["battlefield-1943-reborn"] = { map: "string", maxPlayers: "number" };
RECIPE_SETTING_TYPES["red-eclipse"] = { map: "string" };
for (const field of rimworldDifficulty) RECIPE_SETTING_TYPES["rimworld-together"][`difficulty.${field.key}`] = typeof field.default;
// slot setting below. Party-room settings remain independent.
for (const slug of [
  "morrowind", "teeworlds", "openttd", "assaultcube", "medal-of-honor-allied-assault", "mindustry", "hurry-curry", "deus-ex-goty-edition", "sonic-robo-blast-2-kart",
  "warzone-2100", "bzflag", "supertuxkart", "xonotic", "openarena",
  "0-ad", "0ad", "bombsquad", "wolfenstein-enemy-territory", "team-fortress-2",
  "unvanquished", "hedgewars", "freedoom", "veloren", "freeciv",
  "battlefield-1942-anthology", "counter-strike-source", "goldeneye-source", "open-fortress", "terraria", "unturned", "rimworld-together", "core-keeper", "vintage-story", "factorio", "necesse", "dont-starve-together", "barotrauma", "trackmania",
  "soldier-of-fortune-platinum-edition", "red-eclipse",
  "quake-ii-original",
]) {
  RECIPE_SETTING_TYPES[slug] = { ...RECIPE_SETTING_TYPES[slug], maxPlayers: "number" };
}


/*
 * Settings the recipes below turn into command-line arguments. Every startup
 * setting a game's profile declares (platform/src/lib/serverControl/settings.ts)
 * must appear here AND change the command line; the platform's
 * recipeSettingsCoverage test fails if one is dropped.
 */
for (const [slug, types] of Object.entries({
  xonotic: { gametype: "string", maxplayers: "number", fraglimit_override: "number", timelimit_override: "number" },
  "team-fortress-2": { map: "string", maxplayers: "number" },
  "counter-strike-2": { map: "string", maxplayers: "number" },
  "counter-strike-source": { map: "string", mp_timelimit: "number" },
  "goldeneye-source": { map: "string", mp_timelimit: "number" },
  "open-fortress": { map: "string", mp_timelimit: "number" },
  "medal-of-honor-allied-assault": { map: "string" },
  openmohaa: { map: "string" },
  unvanquished: { map: "string", sv_maxclients: "number" },
  "0-ad": { map: "string" },
  "0ad": { map: "string" },
  bzflag: { maxPlayers: "number", superFlags: "number" },
  openra: { "Server.EnableSingleplayer": "boolean", "Server.LockBots": "boolean" },
  openhv: { "Server.EnableSingleplayer": "boolean", "Server.LockBots": "boolean" },
})) {
  RECIPE_SETTING_TYPES[slug] = { ...RECIPE_SETTING_TYPES[slug], ...types };
}

/**
 * A map/mode name from settings, or the fallback. The platform only sends
 * declared enum options, but this is the command line, so the agent refuses
 * anything that is not a plain map token regardless.
 */
function settingToken(slug, ctx, key, fallback) {
  const value = acceptedSettingsFor(slug, ctx?.settings)[key];
  return typeof value === "string" && /^[A-Za-z0-9_./-]{1,64}$/.test(value) ? value : fallback;
}

/** A numeric setting clamped to a range, or the fallback. */
function settingNumber(slug, ctx, key, fallback, min, max) {
  const value = acceptedSettingsFor(slug, ctx?.settings)[key];
  return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
}

export const BOT_FILL_RECIPES = Object.keys(require("./communityBots.json").fill);
for (const slug of BOT_FILL_RECIPES) {
  RECIPE_SETTING_TYPES[slug] = { ...RECIPE_SETTING_TYPES[slug], botFill: "number" };
}

/** The bot-fill target for a room, or null when none was asked for. */
export function botFillCount(slug, ctx) {
  const value = acceptedSettingsFor(slug, ctx?.settings).botFill;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(63, managedPlayerLimit(ctx) - 1, Math.round(value)));
}

function srb2kartHome(ctx) {
  const id = String(ctx?.partyId || "default").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "default";
  return path.join(HOST_HOME, "srb2kart-servers", `pb-${id}`);
}

function managedPlayerLimit(ctx, fallback = 16) {
  const requested = ctx?.settings?.maxPlayers;
  return Number.isInteger(requested) ? Math.max(2, Math.min(64, requested)) : fallback;
}

/**
 * The settings a recipe will actually honour, filtered to the keys it declares.
 *
 * PlayBound validates a host's choices against the game's schema before they
 * get here (`coerceSettingValues`), but this agent is reachable by anything
 * holding the shared secret and these values are written into a file a game
 * server parses. So the recipe's own keys are the boundary here too: an
 * undeclared key is dropped rather than passed through, and a value of the
 * wrong type is ignored rather than written out to break the spawn.
 */
export function acceptedSettingsFor(slug, settings) {
  const types = RECIPE_SETTING_TYPES[slug];
  if (!types || !settings || typeof settings !== "object") return {};
  const accepted = {};
  for (const [key, expected] of Object.entries(types)) {
    const value = settings[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== expected) continue;
    accepted[key] = value;
  }
  return accepted;
}

/** A recipe's defaults with any accepted host overrides applied. */
export function effectiveSettings(slug, settings) {
  const defaults = RECIPE_DEFAULT_SETTINGS[slug];
  if (!defaults) return {};
  return { ...defaults, ...acceptedSettingsFor(slug, settings) };
}

/**
 * OpenArena settings that can only be delivered at spawn.
 *
 * sv_maxclients is latched in the Quake 3 engine — rcon takes the value and the
 * running server keeps the old one — so it is the one OpenArena setting that
 * cannot go over the live channel. Absent means the argument is not passed at
 * all, which keeps an untouched room identical to what shipped.
 */
function openArenaStartupArgs(settings) {
  const value = settings && typeof settings === "object" ? settings.sv_maxclients : undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) return [];
  return ["+set", "sv_maxclients", String(value)];
}

/**
 * Freedoom's multiplayer server is Zandronum, and its cvars go on the command
 * line as `+name value` — the same form the recipe already uses for
 * `+sv_hostname`.
 *
 * Game mode is the awkward one. Zandronum has no single mode variable: each
 * mode is its own boolean (`ctf 1`, `teamplay 1`, …) and cooperative is the
 * absence of all of them. PlayBound's schema declares one enum, because that is
 * what a host is actually choosing, and the spelling is this function's job.
 *
 * Chocolate Doom understands none of this, so its branch below never calls in
 * here and keeps the plain args it always had.
 */
const ZANDRONUM_MODE_CVARS = {
  deathmatch: "deathmatch",
  teamplay: "teamplay",
  ctf: "ctf",
  duel: "duel",
  lastmanstanding: "lastmanstanding",
};

function freedoomSettingArgs(settings) {
  if (!settings || typeof settings !== "object") return [];
  const args = [];
  const mode = ZANDRONUM_MODE_CVARS[settings.gameMode];
  // "coop" is the absence of a mode flag, not a flag of its own.
  if (mode) args.push(`+${mode}`, "1");
  if (typeof settings.difficulty === "number" && Number.isFinite(settings.difficulty)) {
    args.push("-skill", String(settings.difficulty));
  }
  const max = typeof settings.maxPlayers === "number" && Number.isFinite(settings.maxPlayers) && settings.maxPlayers > 0 ? settings.maxPlayers : null;
  if (max !== null) {
    if (typeof settings.sv_maxplayers !== "number") args.push("+sv_maxplayers", String(max));
    if (typeof settings.sv_maxclients !== "number") args.push("+sv_maxclients", String(max));
  }
  for (const key of ["sv_maxplayers", "sv_maxclients", "fraglimit", "timelimit"]) {
    const value = settings[key];
    if (typeof value === "number" && Number.isFinite(value)) args.push(`+${key}`, String(value));
  }
  return args;
}

/**
 * Settings that go on a command line as their own flags.
 *
 * SuperTuxKart and Space Station 14 both take theirs this way rather than
 * through a config file, so a recipe only has to append what a host chose. An
 * unset value is left off entirely rather than pinned to whatever number this
 * file believes the default is — a room nobody has touched starts exactly as
 * it always did.
 */
function flagArgs(settings, spec) {
  const args = [];
  if (!settings || typeof settings !== "object") return args;
  for (const [key, format] of Object.entries(spec)) {
    const value = settings[key];
    if (value === undefined || value === null) continue;
    const text = typeof value === "boolean" ? String(value) : String(value);
    args.push(...format(text));
  }
  return args;
}

function buildWarzoneAutohostConfig(ctx) {
  const settings = effectiveSettings("warzone-2100", ctx.settings);
  return {
    locked: {
      alliances: true,
      scavengers: true,
      bases: true,
    },
    challenge: {
      map: settings.map,
      maxPlayers: ctx.managed ? Math.min(WARZONE_DEFAULT_SETTINGS.maxPlayers, managedPlayerLimit(ctx, 8)) : settings.maxPlayers,
      scavengers: settings.scavengers,
      alliances: settings.alliances,
      powerLevel: settings.powerLevel,
      bases: settings.bases,
      name: String(ctx.name || "PlayBound.club Party").slice(0, 40),
      techLevel: settings.techLevel,
      spectatorHost: true,
      openSpectatorSlots: settings.openSpectatorSlots,
      blindMode: "none",
    },
  };
}

function firstExisting(candidates) {
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * Where one Unvanquished room keeps its instance state.
 *
 * Per party, because the engine's single-instance check is per homepath — see
 * the recipe. Short-suffixed the same way OpenMOHAA's is, so the directory is
 * traceable to a party without being a full id.
 */
function unvanquishedHome(ctx) {
  // Full sanitized id: an 8-char suffix let spawn tests and rooms whose ids
  // share a tail ("…nquished") collide and forward to each other's instance.
  const id = String(ctx.partyId || "room").replace(/[^A-Za-z0-9_-]/g, "_").slice(-48);
  return path.join(HOST_HOME, "unvanquished", `pb-${id}`);
}

/**
 * The game data, handed back after moving the homepath.
 *
 * Paks live under the default homepath (that is what the engine logs as its
 * pak search path), so an instance pointed at a fresh homepath has no game
 * without these. Both known locations are offered and only the ones that exist
 * are passed, since the engine takes several pakpaths and an absent one is
 * just noise in the log.
 */
function unvanquishedPakPathArgs() {
  const candidates = [
    path.join(HOST_HOME, ".local", "share", "unvanquished", "pkg"),
    path.join(GAMES_ROOT, "unvanquished", "pkg"),
  ];
  const args = [];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) args.push("-pakpath", dir);
  }
  return args;
}

/**
 * OpenRA-family AppImages (OpenHV ships only this) run the game *client*
 * unless told `--server`; the client then sits at "Loading mod" forever on a
 * headless box. Detected by the AppImage magic ("AI" at byte 8).
 */
function appImageServerArgs(binary) {
  if (!binary) return [];
  try {
    const fd = fs.openSync(binary, "r");
    try {
      const buf = Buffer.alloc(3);
      fs.readSync(fd, buf, 0, 3, 8);
      return buf[0] === 0x41 && buf[1] === 0x49 && buf[2] === 0x02 ? ["--server"] : [];
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

/**
 * One directory per world: its config, HOME, and its own save tree.
 *
 * A saved world (ctx.saveKey — the platform's SavedWorld id) outlives the
 * party that started it, so the same group reloads it week after week. Rooms
 * without one fall back to a per-party directory, as before.
 */
function tes3mpRoomDir(ctx) {
  if(ctx?.identityProfile==="morrowind-unix-v1")return path.join(HOST_HOME,"morrowind-servers",`pb-${ctx.partyId}`);
  // A paid server's room is its isolated home, the folder dedicatedDataBackups.js snapshots.
  if (ctx.customerOwned) return customerHomeDir("morrowind-servers", ctx);
  const key = typeof ctx.saveKey === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(ctx.saveKey) ? ctx.saveKey : null;
  if (key) return path.join(TES3MP_CONFIG_DIR, `world-${key}`);
  return path.join(TES3MP_CONFIG_DIR, `pb-${String(ctx.partyId || "room").slice(-16)}`);
}

function gameBin(slug, names) {
  const dir = path.join(GAMES_ROOT, slug);
  return [
    path.join(dir, "run-server"),
    ...names.map((n) => path.join(dir, n)),
    ...names.map((n) => `/usr/lib/${slug}/bin/${n}`),
    ...names.map((n) => `/usr/lib/hedgewars/bin/${n}`),
    ...names.map((n) => `/usr/games/${n}`),
    ...names.map((n) => `/usr/bin/${n}`),
    ...names.map((n) => `/usr/local/bin/${n}`),
  ];
}

function openRaMod(editionSlug) {
  const raw = String(editionSlug || "").toLowerCase();
  if (raw === "crystallized-nexus") return "cn";
  // OpenE2140 before dune/ra — portable only ships mod e2140.
  if (raw.includes("e2140") || raw.includes("opene2140") || raw.includes("earth-2140")) {
    return "e2140";
  }
  if (raw.includes("cnc") || raw.includes("tiberian") || raw === "td") return "cnc";
  if (raw.includes("d2k") || raw.includes("dune")) return "d2k";
  if (raw.includes("combined") || raw.includes("ca")) return "ca";
  if (raw.includes("openhv") || raw === "hv") return "hv";
  if (["ra2","rv","romanovs-vengeance"].includes(raw)) return "rv";
  return "ra";
}

/**
 * Official edition: honor party.openRaMod (ra/cnc/d2k).
 * Fixed-mod editions: always infer from editionSlug so a stale openRaMod
 * cannot force Game.Mod=ra onto Combined Arms / OpenE2140 / etc.
 */
function resolveOpenRaServerMod(ctx) {
  const ed = String(ctx?.editionSlug || "").toLowerCase().trim();
  const implied = openRaMod(ed);
  const official = !ed || ed === "official";
  if (official) {
    const explicit = String(ctx?.mod || "").toLowerCase().trim();
    if (explicit === "ra" || explicit === "cnc" || explicit === "d2k" || explicit === "ts") {
      return explicit;
    }
    return implied;
  }
  return implied;
}

export const recipes = {
  "arma-cold-war-assault-remastered": createCwrRecipe({ gamesRoot: GAMES_ROOT, homeRoot: HOST_HOME, playerLimit: managedPlayerLimit }),
  "deus-ex-goty-edition": {
    portStart: 7790,
    portEnd: 7850,
    portStride: 3,
    portSpan: 3, // gameplay, query, and uplink all bind UDP sockets
    protocol: "udp",
    binaries: [path.join(HX_BASE, "run-server")],
    // Isolated servers run the sealed bundle's console server; no host room.
    resolveBinary: (candidates, ctx) => ctx?.identityProfile === "deus-ex-goty-edition-unix-v1" ? firstExisting([path.join(HX_BASE, "System", "HCC.exe")]) : firstExisting(candidates),
    identityStartupReadyTimeoutMs: 240_000,
    cwd: (_port, ctx) => path.join(hxRoomDir(ctx), "System"),
    spawnEnv: (_port, ctx) => ctx?.identityProfile === "deus-ex-goty-edition-unix-v1" ? {} : ({
      WINEPREFIX: path.join(hxRoomDir(ctx), ".wine"),
      WINEDEBUG: "-all",
    }),
    prepareSpawn: async (port, ctx) => {
      prepareHxRoom(port, {
        ...ctx,
        maxPlayers: ctx.managed ? managedPlayerLimit(ctx, 8) : ctx.maxPlayers,
      });
    },
    args: () => ["server", "01_NYC_UNATCOIsland", "-ini=HX.ini", "-userini=HXUser.ini", "-log=HXServer.log"],
    startupReadyTimeoutMs: 120_000, // first Wine prefix takes time to initialize
    startupGraceMs: 2000,
  },
  morrowind: {
    portStart: 25565,
    portEnd: 25585,
    protocol: "udp",
    startupGraceMs: 1500,
    /*
     * The ELF first, not the `tes3mp-server` bash wrapper beside it. That
     * wrapper does `cd "$(dirname $0)"` before exec'ing, which would land the
     * process in the install directory and silently ignore the per-room config
     * and `server/` tree written below — every party would get the stock
     * settings. Skipping it costs only the two things it did: LD_LIBRARY_PATH
     * for the bundled Boost 1.67, set in spawnEnv, and a resources path, which
     * defaults to ./resources relative to cwd and so has to be absolute here.
     */
    binaries: gameBin("morrowind", ["tes3mp-server.x86_64", "tes3mp-server"]),
    /*
     * HOME is the room directory. TES3MP always loads the install's
     * tes3mp-server-default.cfg and ignores any config in cwd, so the only
     * per-room override is the user config at $HOME/.config/openmw/. Without
     * it every room shared port 25565 and one save tree in the install dir.
     */
    spawnEnv: (_port, ctx) => ctx?.identityProfile==="morrowind-unix-v1"?{}:({
      LD_LIBRARY_PATH: path.join(GAMES_ROOT, "morrowind", "lib"),
      HOME: tes3mpRoomDir(ctx),
    }),
    prepareSpawn: async (port, ctx) => {
      fs.mkdirSync(TES3MP_CONFIG_DIR, { recursive: true });
      const settings = acceptedSettingsFor("morrowind", ctx.settings);
      const safe = (value, fallback = "") => String(value ?? fallback).replace(/[\r\n]/g, " ").trim();
      const config = [
        "[General]",
        "localAddress = 0.0.0.0",
        `port = ${port}`,
        `maximumPlayers = ${ctx.managed ? managedPlayerLimit(ctx, 8) : Number(settings.maximumPlayers) || Number(ctx.maxPlayers) || 8}`,
        `hostname = ${safe(settings.hostname, ctx.name || "PlayBound.club Party")}`,
        "logLevel = 1",
        `password = ${safe(settings.password)}`,
        "",
        "[Plugins]",
        "home = ./server",
        "plugins = serverCore.lua",
        "",
        "[MasterServer]",
        "enabled = false",
        "address = master.tes3mp.com",
        "port = 25561",
        "rate = 10000",
        "",
      ].join("\n");
      const room = tes3mpRoomDir(ctx);
      const roomServer = path.join(room, "server");
      const userConfigDir = path.join(room, ".config", "openmw");
      fs.mkdirSync(userConfigDir, { recursive: true });
      fs.writeFileSync(
        path.join(userConfigDir, "tes3mp-server.cfg"),
        config.replace("home = ./server", `home = ${roomServer}`),
        "utf8"
      );
      const sourceServer = path.join(GAMES_ROOT, "morrowind", "server");
      // Scripts track the install on every start. Saves belong to the room:
      // never copied from the template (it holds other parties' players and
      // world state) and never overwritten when this room restarts.
      const saveDirs = new Set(["player", "cell", "map", "world"].map((d) => path.join(sourceServer, "data", d)));
      fs.cpSync(sourceServer, roomServer, {
        recursive: true,
        force: true,
        filter: (src) => {
          for (const dir of saveDirs) {
            if (src.startsWith(dir + path.sep)) return false;
          }
          if (src.startsWith(path.join(sourceServer, "data") + path.sep)) {
            const dest = path.join(roomServer, path.relative(sourceServer, src));
            if (fs.existsSync(dest) && fs.statSync(dest).isFile()) return false;
          }
          return true;
        },
      });
      const luaConfig = path.join(roomServer, "scripts", "config.lua");
      if (settings.gameMode && fs.existsSync(luaConfig)) {
        const safeMode = safe(settings.gameMode, "Default").replace(/["\\]/g, "");
        const lua = fs.readFileSync(luaConfig, "utf8").replace(
          /^config\.gameMode\s*=.*$/m,
          `config.gameMode = "${safeMode}"`
        );
        fs.writeFileSync(luaConfig, lua, "utf8");
      }
      /*
       * Always install the admin hook. Pre-seeding the allowlist with the
       * PlayBound username is best-effort only — the reliable path is Claim
       * admin in the Ctrl+P panel after the host logs into TES3MP.
       */
      const injected = injectPlayboundAdmin(
        roomServer,
        ctx.leaderUsername ? [ctx.leaderUsername] : []
      );
      if (!injected.ok) {
        console.warn(`[morrowind] playbound admin inject skipped: ${injected.reason}`);
      }
    },
    args: () => ["--resources", path.join(GAMES_ROOT, "morrowind", "resources")],
    cwd: (_port, ctx) => tes3mpRoomDir(ctx),
  },
  teeworlds: {
    portStart: 8303,
    portEnd: 8323,
    protocol: "udp",
    // install.sh installs the apt package, whose binary is /usr/games/teeworlds-server.
    binaries: gameBin("teeworlds", ["teeworlds_srv", "teeworlds-server"]),
    args: (port, ctx) => ["-f", teeworldsConfigPath(ctx), `sv_port ${port}`],
    // The server only opens settings files below the folder it starts in. From
    // its own folder it skipped ours, so rooms ran on defaults and went public.
    cwd: () => "/",
    prepareSpawn: async (port, ctx) => {
      fs.mkdirSync(TEEWORLDS_CONFIG_DIR, { recursive: true });
      const s = effectiveSettings("teeworlds", ctx.settings);
      const safeMap = String(s.sv_map || "dm1").replace(/[^a-zA-Z0-9_-]/g, "") || "dm1";
      const safeMode = String(s.sv_gametype || "dm").replace(/[^a-zA-Z0-9_-]/g, "") || "dm";
      const maxClients = ctx.managed ? managedPlayerLimit(ctx) : Number(s.sv_max_clients);
      const specSlots = Number.isFinite(Number(s.sv_spectator_slots)) ? Number(s.sv_spectator_slots) : 0;
      const scoreLimit = Number.isFinite(Number(s.sv_scorelimit)) ? Number(s.sv_scorelimit) : 20;
      const timeLimit = Number.isFinite(Number(s.sv_timelimit)) ? Number(s.sv_timelimit) : 10;

      fs.writeFileSync(
        teeworldsConfigPath(ctx),
        [
          `sv_name ${teeworldsServerName(ctx.name)}`,
          `sv_port ${port}`,
          "sv_register 0",
          `sv_map ${safeMap}`,
          `sv_gametype ${safeMode}`,
          `sv_max_clients ${maxClients}`,
          `sv_spectator_slots ${specSlots}`,
          `sv_scorelimit ${scoreLimit}`,
          `sv_timelimit ${timeLimit}`,
          "sv_motd Private PlayBound party server",
          "",
        ].join("\n")
      );
    },
  },
  /*
   * Official dedicated binary (bin_unix/linux_64_server). Must run with cwd at
   * the package root so config/ and packages/ resolve. -f sets game UDP port;
   * the engine always also binds port+1 for info — hence portStride: 2.
   * -mlocalhost keeps private party rooms off the public master.
   */
  /*
   * Hypersomnia's headless dedicated server.
   *
   * `--appimage-extract-and-run` is not optional guesswork: the project's own
   * guide uses it because the host may not have FUSE, and without it the
   * AppImage refuses to mount. The extraction goes to /tmp and the binary is
   * under 30 MB, so the cost is negligible.
   *
   * No `--daily-autoupdate`: that flag makes the server restart itself at 3 AM
   * to patch, which is right for a community server and wrong for a party room
   * PlayBound started for one session. The agent owns this process lifecycle.
   *
   * Port is passed on the command line rather than in the config, because
   * `--server-port` is the flag the CLI parser exposes and the room's port is
   * assigned per spawn.
   */
  hypersomnia: {
    portStart: 8412,
    portEnd: 8432,
    protocol: "udp",
    binaries: gameBin("hypersomnia", [
      "Hypersomnia-Headless.AppImage",
      "Hypersomnia.AppImage",
    ]),
    args: (port, ctx) => [
      "--appimage-extract-and-run",
      // The installation queue owns updates; upstream otherwise replaces the
      // shared AppImage before starting this room, outside our drain/rollback.
      "--no-update-on-launch",
      "--dedicated-server",
      "--server-port",
      String(port),
      "--appdata-dir",
      hypersomniaAppdataDir(ctx),
    ],
    prepareSpawn: async (port, ctx) => {
      const confDir = path.join(hypersomniaAppdataDir(ctx), "user", "conf.d");
      fs.mkdirSync(confDir, { recursive: true });
      fs.writeFileSync(
        // Lexicographic order decides which config wins, and the server may add
        // its own files here later. A leading digit keeps ours last.
        path.join(confDir, "50-playbound.json"),
        `${JSON.stringify(
          {
            self_update: { update_on_launch: false },
            server_start: { port, slots: managedPlayerLimit(ctx) },
            server: {
              server_name: hypersomniaServerName(ctx.name),
              // A one-element array is the combined casual team target. Odd values round up per team.
              ...(botFillCount("hypersomnia", ctx) === null ? {} : {
                bot_quota: [2 * Math.floor(botFillCount("hypersomnia", ctx) / 2)],
              }),
              // A private party room has no business on the public list.
              daily_autoupdate: false,
              // Downloading every community map can exceed the agent's bind timeout.
              // The standard arena is bundled with the server.
              sync_all_external_arenas_on_startup: false,
              arena: "de_cyberaqua",
            },
            // Ranked logistics freeze a match when someone drops and force
            // overtime, which is tournament behaviour, not party behaviour.
            num_ranked_servers: 0,
            num_casual_servers: 1,
          },
          null,
          2
        )}\n`
      );
    },
  },
  assaultcube: {
    portStart: 28763,
    portEnd: 28782,
    protocol: "udp",
    portStride: 2,
    resolveBinary: (candidates, ctx) => ctx?.identityProfile === "assaultcube-unix-v1"
      ? firstExisting([path.join(GAMES_ROOT, "assaultcube", "bin_unix", "linux_64_server")])
      : firstExisting(candidates),
    binaries: [
      path.join(GAMES_ROOT, "assaultcube", "ac_server"),
      path.join(GAMES_ROOT, "assaultcube", "bin_unix", "linux_64_server"),
      path.join(GAMES_ROOT, "assaultcube", "bin_unix", "linux_server"),
      ...gameBin("assaultcube", ["ac_server", "linux_64_server", "linux_server"]),
    ],
    cwd: () => path.join(GAMES_ROOT, "assaultcube"),
    args: (port, ctx) => {
      const name = String(ctx.name || "PlayBound AssaultCube")
        .replace(/[\x00-\x1f\x7f"]+/g, " ")
        .trim()
        .slice(0, 40);
      return [`-c${managedPlayerLimit(ctx)}`, `-n${name}`, `-f${port}`, `-mlocalhost`];
    },
    startupGraceMs: 1500,
  },
  "medal-of-honor-allied-assault": {
    portStart: 12203,
    portEnd: 12222,
    protocol: "udp",
    binaries: gameBin("openmohaa", ["omohaaded"]),
    cwd: () => path.join(GAMES_ROOT, "openmohaa"),
    prepareSpawn: async (_port, ctx) => {
      const home = path.join(HOST_HOME, "openmohaa", `pb-${ctx.partyId.slice(-8)}`);
      fs.mkdirSync(path.join(home, "main"), { recursive: true });
    },
    args: (port, ctx) => {
      const home = path.join(HOST_HOME, "openmohaa", `pb-${ctx.partyId.slice(-8)}`);
      return [
        "+set", "fs_homepath", home,
        "+set", "net_port", String(port),
        "+set", "sv_hostname", String(ctx.name || "PlayBound OpenMOHAA").slice(0, 48),
        "+set", "sv_gamespy", "0",
        "+set", "sv_maxclients", String(managedPlayerLimit(ctx)),
        "+set", "g_gametype", "1",
        // OpenMOHAA's own fill: bots join until sv_minPlayers are playing and
        // leave as people join; sv_maxbots must allow that many.
        ...(botFillCount("medal-of-honor-allied-assault", ctx)
          ? ["+set", "sv_maxbots", String(botFillCount("medal-of-honor-allied-assault", ctx)), "+set", "sv_minPlayers", String(botFillCount("medal-of-honor-allied-assault", ctx))]
          : []),
        "+map", settingToken("medal-of-honor-allied-assault", ctx, "map", "dm/mohdm1"),
      ];
    },
    startupGraceMs: 2500,
    spawnEnv: isolatedHomeEnv("openmohaa-servers"),
  },
  openra: {
    portStart: 1234,
    portEnd: 1250,
    protocol: "tcp",
    // Combined Arms indexes its bundled map catalog on a cold start.
    startupReadyTimeoutMs: 120_000,
    binaries: [
      ...gameBin("openra", ["OpenRA.Server", "openra-server"]),
      ...gameBin("combined-arms", ["OpenRA.Server", "openra-server"]),
      ...gameBin("romanovs-vengeance", ["OpenRA.Server"]),
      ...gameBin("tiberian-dawn-hd", ["OpenRA.Server"]),
      ...gameBin("crystallized-nexus", ["OpenRA.Server"]),
      ...gameBin("openhv", ["OpenHV.Server", "openhv-server", "OpenRA.Server"]),
      ...gameBin("earth-2140-trilogy", ["OpenRA.Server", "OpenE2140", "openra-server"]),
      ...gameBin("opene2140", ["OpenRA.Server", "OpenE2140", "openra-server"]),
    ],
    resolveBinary: (candidates, ctx) => {
      const ed = String(ctx?.editionSlug || "").toLowerCase();
      const mod = resolveOpenRaServerMod(ctx);
      if(ctx?.identityProfile==="openra-unix-v1") {
        const family=ed==="crystallized-nexus"?"crystallized-nexus":ed==="tiberian-dawn-hd"?"tiberian-dawn-hd":mod==="rv"?"romanovs-vengeance":mod==="ca"?"combined-arms":mod==="hv"?"openhv":mod==="e2140"?"earth-2140-trilogy":["ra","cnc","d2k"].includes(mod)?"openra":null;
        if(!family)return null;
        const binary=family==="openhv"?"OpenHV.Server":family==="earth-2140-trilogy"?"OpenE2140":"OpenRA.Server";
        // Identity handoff must select the reviewed engine, never run-server
        // wrappers or another edition's fallback binary.
        return firstExisting([path.join(GAMES_ROOT,family,binary)]);
      }
      if (ed === "crystallized-nexus") return firstExisting(gameBin("crystallized-nexus", ["OpenRA.Server"]));
      if (ed === "tiberian-dawn-hd") return firstExisting(gameBin("tiberian-dawn-hd", ["OpenRA.Server"]));
      if (mod === "rv") return firstExisting(gameBin("romanovs-vengeance", ["OpenRA.Server"]));
      if (ed.includes("combined") || ed === "ca" || mod === "ca") {
        return firstExisting(gameBin("combined-arms", ["OpenRA.Server", "openra-server"]));
      }
      if (ed.includes("openhv") || ed === "hv" || mod === "hv") {
        return firstExisting(gameBin("openhv", ["OpenHV.Server", "openhv-server", "OpenRA.Server"]));
      }
      if (
        ed.includes("e2140") ||
        ed.includes("opene2140") ||
        ed.includes("earth-2140") ||
        mod === "e2140"
      ) {
        return firstExisting([
          ...gameBin("earth-2140-trilogy", ["OpenRA.Server", "OpenE2140", "openra-server"]),
          ...gameBin("opene2140", ["OpenRA.Server", "OpenE2140", "openra-server"]),
        ]);
      }
      if (mod === "ts") return null; // No reviewed Tiberian Sun package exists.
      if (!["","official","openra","red-alert","tiberian-dawn","dune-2000","ra","cnc","d2k"].includes(ed)) return null;
      return firstExisting(gameBin("openra", ["OpenRA.Server", "openra-server"]));
    },
    args: (port, ctx, binary) => [
      ...appImageServerArgs(binary),
      // ctx.mod is an explicit override for the "official" edition, which is
      // one client covering ra/cnc/d2k — editionSlug alone can't say which.
      // Fixed-mod editions (CA, HV, e2140, ra2) must not be overridden by a
      // stale party.openRaMod left over from Official.
      `Game.Mod=${resolveOpenRaServerMod(ctx)}`,
      `Server.Name=${ctx.name}`,
      `Server.ListenPort=${port}`,
      `Server.AdvertiseOnline=${ctx.managed ? "True" : "False"}`,
      `Server.EnableSingleplayer=${acceptedSettingsFor("openra", ctx?.settings)["Server.EnableSingleplayer"] === true ? "True" : "False"}`,
      `Server.LockBots=${acceptedSettingsFor("openra", ctx?.settings)["Server.LockBots"] === true ? "True" : "False"}`,
      "Server.OrderLatency=5",
    ],
    spawnEnv: (port,ctx)=>ctx?.identityProfile==="openra-unix-v1"?{}:isolatedHomeEnv("openra-servers")(port,ctx),
  },
  "earth-2140-trilogy": {
    spawnEnv: (port,ctx)=>ctx?.identityProfile==="earth-2140-trilogy-unix-v1"?{}:isolatedHomeEnv("earth-2140-servers")(port,ctx),
    portStart: 1275,
    portEnd: 1290,
    protocol: "tcp",
    binaries: [
      ...gameBin("earth-2140-trilogy", ["OpenRA.Server", "OpenE2140", "openra-server"]),
      ...gameBin("opene2140", ["OpenRA.Server", "OpenE2140", "openra-server"]),
    ],
    args: (port, ctx, binary) => [
      ...appImageServerArgs(binary),
      "Game.Mod=e2140",
      `Server.Name=${ctx.name}`,
      `Server.ListenPort=${port}`,
      `Server.AdvertiseOnline=${ctx.managed ? "True" : "False"}`,
      `Server.EnableSingleplayer=${acceptedSettingsFor("openra", ctx?.settings)["Server.EnableSingleplayer"] === true ? "True" : "False"}`,
      `Server.LockBots=${acceptedSettingsFor("openra", ctx?.settings)["Server.LockBots"] === true ? "True" : "False"}`,
      "Server.OrderLatency=5",
    ],
  },
  openttd: {
    portStart: 3979,
    portEnd: 3999,
    protocol: "both",
    binaries: gameBin("openttd", ["openttd"]),
    args: (port, ctx) => ["-D", `0.0.0.0:${port}`, ...(ctx.managed ? ["-c", path.join(HOST_HOME, "openttd", `pb-${ctx.partyId.slice(-16)}.cfg`)] : [])],
    prepareSpawn: async (_port, ctx) => {
      if (!ctx.managed) return;
      const dir = path.join(HOST_HOME, "openttd");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `pb-${ctx.partyId.slice(-16)}.cfg`),
        `[network]\nmax_clients = ${managedPlayerLimit(ctx)}\n`, "utf8");
    },
    startupGraceMs: 1500,
    spawnEnv: (_port, ctx) => {
      if (ctx.customerOwned) {
        const id = String(ctx.partyId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(-24);
        const home = path.join(HOST_HOME, "openttd-servers", `pb-${id}`);
        fs.mkdirSync(home, { recursive: true, mode: 0o700 });
        return { HOME: home, XDG_DATA_HOME: home, XDG_CONFIG_HOME: home };
      }
      return { HOME: HOST_HOME, XDG_DATA_HOME: HOST_HOME };
    },
  },
  luanti: {
    portStart: 30000,
    portEnd: 30020,
    protocol: "udp",
    binaries: gameBin("luanti", ["luantiserver", "minetestserver"]),
    args: (port, ctx) => {
      const world = luantiWorldDir(ctx);
      const config = path.join(world, "playbound.conf");
      return [
        "--port",
        String(port),
        "--world",
        world,
        "--gameid",
        "minetest",
        "--config",
        config,
        "--logfile",
        path.join(ctx.customerOwned ? customerHomeDir("luanti-servers", ctx) : path.join(HOST_HOME, "logs"), "minetest.log"),
      ];
    },
    prepareSpawn: async (port, ctx) => {
      fs.mkdirSync(path.join(HOST_HOME, "logs"), { recursive: true });
      const world = luantiWorldDir(ctx);
      fs.mkdirSync(world, {
        recursive: true,
      });
      fs.writeFileSync(path.join(world, "playbound.conf"), [
        `server_announce = ${ctx.managed ? "true" : "false"}`,
        // The distro wrapper injects /etc/minetest/minetest.conf, whose
        // protocol-less legacy URL otherwise survives into this room.
        ...(ctx.managed ? [
          "serverlist_url = https://servers.luanti.org",
          // The VPS announces over IPv6, but this process listens on IPv4.
          // Point the list's reachability probe at the actual room address.
          `server_address = ${process.env.GAME_HOST_PUBLIC_IP}`,
        ] : []),
        `server_name = ${ctx.managed ? "PlayBound.Club Community Server" : "PlayBound Private Party"}`,
        "server_description = Hosted by PlayBound",
        `max_users = ${managedPlayerLimit(ctx)}`,
        "",
      ].join("\n"));
      /*
       * Ubuntu's minetest-server / luanti-server packages enable a systemd unit
       * that owns UDP 30000 by default. Our in-memory port map cannot see that,
       * so free the chosen port (and common orphans) before spawn.
       */
      try {
        await execFileAsync("fuser", ["-k", `${port}/udp`, `${port}/tcp`]);
      } catch {
        /* port was free */
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    },
    spawnEnv: isolatedHomeEnv("luanti-servers"),
  },
  /*
   * Hurry Curry! — WebSocket/JSON over TCP.
   *
   * `--listen` takes a full SocketAddr and defaults to [::]:27032; binding
   * [::] covers v4 and v6. Deliberately NOT passing --register: a PlayBound
   * party room is private to that party, and announcing every ephemeral room
   * to the public registry at registry.hurrycurry.org would spam a
   * community list with rooms nobody outside the party can use.
   */
  /*
   * SRB2Kart v1.6, built from the official STJr/Kart-Public v1.6 source with
   * the release's Linux asset pack (players install the same v1.6 release).
   * One UDP port per room. -home keeps each room's config and log apart.
   */
  "sonic-robo-blast-2-kart": {
    portStart: 5029,
    portEnd: 5049,
    protocol: "udp",
    binaries: gameBin("sonic-robo-blast-2-kart", ["srb2kart"]),
    cwd: () => path.join(GAMES_ROOT, "sonic-robo-blast-2-kart"),
    startupReadyTimeoutMs: 45_000,
    prepareSpawn: async (_port, ctx) => {
      if (ctx.identityProfile === "sonic-robo-blast-2-kart-unix-v1") return;
      fs.mkdirSync(srb2kartHome(ctx), { recursive: true, mode: 0o700 });
    },
    args: (port, ctx) => ctx.identityProfile === "sonic-robo-blast-2-kart-unix-v1" ? [] : [
      "-dedicated",
      "-port", String(port),
      "-home", srb2kartHome(ctx),
      "+servername", String(ctx.name || "PlayBound Kart").replace(/[^\w .!'-]/g, "").slice(0, 31) || "PlayBound Kart",
      "+maxplayers", String(ctx.managed ? Math.min(16, managedPlayerLimit(ctx, 8)) : 8),
      "+advertise", "0",
    ],
  },
  "hurry-curry": {
    portStart: 27032,
    portEnd: 27052,
    protocol: "tcp",
    binaries: gameBin("hurry-curry", ["hurrycurry-server"]),
    cwd: () => path.join(GAMES_ROOT, "hurry-curry"),
    prepareSpawn: async () => {
      const hcDir = path.join(GAMES_ROOT, "hurry-curry");
      const dataDir = path.join(hcDir, "data");
      if (!fs.existsSync(dataDir)) {
        const dataUrl =
          process.env.HURRY_CURRY_DATA_URL ||
          "https://hurrycurry-download.metamuffin.org/data.zip";
        const tmpZip = path.join("/tmp", `hc-data-${Date.now()}.zip`);
        try {
          const res = await fetch(dataUrl);
          if (res.ok) {
            const buf = Buffer.from(await res.arrayBuffer());
            await fs.promises.writeFile(tmpZip, buf);
            await execFileAsync("unzip", ["-qo", tmpZip, "-d", hcDir]);
            await fs.promises.unlink(tmpZip).catch(() => {});
          }
        } catch (err) {
          console.warn("[hurry-curry] could not auto-download data.zip:", err);
        }
      }
    },
    args: (port, ctx) => {
      const dataDir = path.join(GAMES_ROOT, "hurry-curry", "data");
      return [
        "--listen",
        `0.0.0.0:${port}`,
        "--server-name",
        String(ctx.name || "PlayBound Hurry Curry").slice(0, 40),
        ...(ctx.managed ? ["--max-players", String(managedPlayerLimit(ctx))] : []),
        ...(ctx.managed ? ["--register", "--register-uri", `ws://${process.env.GAME_HOST_PUBLIC_IP}:${port}`] : []),
        "--data-dir",
        dataDir,
      ];
    },
    spawnEnv: isolatedHomeEnv("hurry-curry-servers"),
  },
  mindustry: {
    portStart: 6567,
    portEnd: 6587,
    protocol: "both",
    binaries: [
      ...gameBin("mindustry", ["run-server"]),
      "/usr/bin/java",
    ],
    args: (port, ctx) => {
      const jar = firstExisting([
        path.join(GAMES_ROOT, "mindustry", "server-release.jar"),
        path.join(GAMES_ROOT, "mindustry", "Mindustry.jar"),
      ]);
      if (jar) return ["-jar", jar];
      return [];
    },
    resolveBinary: (candidates, ctx) => {
      const jar = firstExisting([
        path.join(GAMES_ROOT, "mindustry", "server-release.jar"),
        path.join(GAMES_ROOT, "mindustry", "Mindustry.jar"),
      ]);
      const wrapper = firstExisting(gameBin("mindustry", ["run-server"]));
      if (ctx?.identityProfile === "mindustry-unix-v1") return jar && fs.existsSync("/usr/bin/java") ? "/usr/bin/java" : null;
      if (wrapper) return wrapper;
      if (jar && fs.existsSync("/usr/bin/java")) return "/usr/bin/java";
      return firstExisting(candidates);
    },
    // Mindustry writes ./config relative to its cwd; the default (the binary's
    // directory, or /usr/bin for bare java) is not writable by the agent.
    cwd: (_port, ctx) => {
      const id = String(ctx.partyId || "room").replace(/[^A-Za-z0-9_-]/g, "_").slice(-48);
      const dir = path.join(HOST_HOME, "mindustry", `pb-${id}`);
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    },
    startupReadyTimeoutMs: 30_000,
    stdin: (port, ctx) => `config name ${ctx.name}\nconfig port ${port}\n${ctx.managed ? `playerlimit ${managedPlayerLimit(ctx)}\n` : ""}host\n`,
  },
  ysoccer: {
    portStart: 24500,
    portEnd: 24520,
    protocol: "both",
    binaries: [
      path.join(GAMES_ROOT, "ysoccer", "ysoccer-server.jar"),
      "/usr/bin/java",
    ],
    resolveBinary: () => {
      const jar = path.join(GAMES_ROOT, "ysoccer", "ysoccer-server.jar");
      if (fs.existsSync(jar) && fs.existsSync("/usr/bin/java")) return "/usr/bin/java";
      return null;
    },
    args: (port) => [
      "-jar",
      path.join(GAMES_ROOT, "ysoccer", "ysoccer-server.jar"),
      String(port),
      String(port),
    ],
    cwd: () => path.join(GAMES_ROOT, "ysoccer"),
  },
  hedgewars: {
    portStart: 46631,
    portEnd: 46650,
    protocol: "both",
    binaries: gameBin("hedgewars", ["hedgewars-server"]),
    args: (port) => ["-p", String(port)],
  },
  "warzone-2100": {
    portStart: 2100,
    portEnd: 2120,
    protocol: "both",
    binaries: gameBin("warzone-2100", ["run-server", "warzone2100"]),
    resolveBinary: () => fs.existsSync(path.join(GAMES_ROOT, "warzone-2100/runtime"))
      ? firstExisting([path.join(GAMES_ROOT, "warzone-2100/runtime/warzone2100")])
      : firstExisting([
        path.join(GAMES_ROOT, "warzone-2100", "run-server"),
        "/usr/games/warzone2100.real",
        "/usr/lib/warzone2100/warzone2100.real",
        "/usr/lib/x86_64-linux-gnu/warzone2100/warzone2100.real",
        "/usr/lib/warzone2100/warzone2100",
        "/usr/lib/x86_64-linux-gnu/warzone2100/warzone2100",
        ...gameBin("warzone-2100", ["warzone2100"]),
      ]),
    prepareSpawn: async (_port, ctx) => {
      const autohostDir = ctx?.customerOwned ? path.join(customerHomeDir("warzone-2100-servers", ctx), "autohost") : WZ_AUTOHOST_DIR;
      fs.mkdirSync(autohostDir, { recursive: true });
      const autohostId = warzoneAutohostId(ctx);
      fs.writeFileSync(
        path.join(autohostDir, `${autohostId}.json`),
        JSON.stringify(buildWarzoneAutohostConfig(ctx), null, 2)
      );
    },
    args: (port, ctx) => [
      ...(fs.existsSync(path.join(GAMES_ROOT, "warzone-2100/runtime")) ? [`--datadir=${path.join(GAMES_ROOT, "warzone-2100/runtime/data")}`] : []),
      `--configdir=${ctx?.customerOwned ? customerHomeDir("warzone-2100-servers", ctx) : WZ_CONFIG_DIR}`,
      // Warzone 4.7 resolves the name literally; without ".json" it reports
      // "Missing specified file: autohost/<id>" and exits.
      `--autohost=${warzoneAutohostId(ctx)}.json`,
      `--gameport=${port}`,
      "--startplayers=1",
      "--headless",
      "--nosound",
    ],
    startupGraceMs: 2500,
    spawnEnv: (port,ctx)=>ctx?.identityProfile==="warzone-2100-unix-v1"?{}:isolatedHomeEnv("warzone-2100-servers")(port,ctx),
  },
  freeciv: {
    portStart: 5556,
    portEnd: 5576,
    protocol: "tcp",
    binaries: gameBin("freeciv", ["freeciv-server"]),
    resolveBinary: () => fs.existsSync(path.join(GAMES_ROOT,"freeciv/runtime")) ? firstExisting([path.join(GAMES_ROOT,"freeciv/runtime/bin/freeciv-server")]) : firstExisting(gameBin("freeciv",["freeciv-server"])),
    cwd: (_port,ctx) => ctx?.customerOwned ? customerHomeDir("freeciv-servers",ctx) : path.join(GAMES_ROOT,"freeciv"),
    args: (port, ctx) => [
      "-p", String(port),
      ...(ctx?.managed ? ["--read", freecivScriptPath(ctx)] : []),
      ...(ctx?.customerOwned ? ["--saves", freecivSavesDir(ctx)] : []),
    ],
    prepareSpawn: async (_port, ctx) => {
      if (!ctx?.managed) return;
      fs.mkdirSync(freecivRoomDir(ctx), { recursive: true, mode: 0o700 });
      if (ctx.customerOwned) fs.mkdirSync(freecivSavesDir(ctx), { recursive: true, mode: 0o700 });
      fs.writeFileSync(freecivScriptPath(ctx), `set maxplayers ${managedPlayerLimit(ctx)}\n`, "utf8");
    },
    spawnEnv: (port, ctx) => ctx?.identityProfile === "freeciv-unix-v1" ? {} : ({
      ...(ctx?.customerOwned ? isolatedHomeEnv("freeciv-servers")(port, ctx) : {}),
      ...(fs.existsSync(path.join(GAMES_ROOT,"freeciv/runtime")) ? {LD_LIBRARY_PATH:["lib","lib/x86_64-linux-gnu"].map(name=>path.join(GAMES_ROOT,"freeciv/runtime",name)).join(path.delimiter),FREECIV_DATA_PATH:path.join(GAMES_ROOT,"freeciv/runtime/share/freeciv")} : {}),
    }),
  },
  bzflag: {
    // Ubuntu's bzflag-server unit commonly owns/restarts on the default 5154.
    // PlayBound rooms use the adjacent range instead of racing that service.
    portStart: 5155,
    portEnd: 5174,
    protocol: "both",
    binaries: gameBin("bzflag", ["bzfs"]),
    // With no -world/-c/-cr, BZFS generates a random FFA world. Keep this
    // ephemeral room private and enable the familiar jump/ricochet rules.
    args: (port, ctx) => [
      "-p", String(port), "-offa", "-q", "-j", "+r",
      "+s", String(settingNumber("bzflag", ctx, "superFlags", 10, 0, 100)),
      "-mp", String(ctx?.managed ? managedPlayerLimit(ctx) : settingNumber("bzflag", ctx, "maxPlayers", 8, 2, 64)),
    ],
  },
  supertuxkart: {
    portStart: 2759,
    portEnd: 2779,
    // Reserve a private discovery socket beside gameplay for isolated engines.
    // Stock engines retain their legacy shared discovery port.
    portStride: 2,
    portSpan: 2,
    protocol: "both",
    binaries: gameBin("supertuxkart", ["supertuxkart"]),
    args: (port, ctx) => [
      `--lan-server=${ctx.name}`,
      `--port=${port}`,
      "--no-graphics",
      ...flagArgs({ ...acceptedSettingsFor("supertuxkart", ctx.settings), ...(ctx.managed ? { "max-players": Math.min(8, managedPlayerLimit(ctx)) } : {}) }, {
        mode: (v) => [`--mode=${v}`],
        difficulty: (v) => [`--difficulty=${v}`],
        "max-players": (v) => [`--max-players=${v}`],
      }),
    ],
  },
  xonotic: {
    // DarkPlaces rcon in its plain (rcon_secure 0) form: the Quake 3 packet with
    // an "n" reply header. Only the agent on this box knows the password.
    rcon: "darkplaces",
    portStart: 26000,
    portEnd: 26020,
    protocol: "udp",
    binaries: gameBin("xonotic", [
      "xonotic-linux64-dedicated",
      "xonotic-dedicated",
    ]),
    /*
     * The dedicated binary quits at startup ("Dedicated server requires
     * server.cfg in your config directory") without this file. Everything
     * PlayBound sets is on the command line, so an empty one is enough.
     */
    prepareSpawn: async (_port, ctx) => {
      const dir = path.join(ctx?.customerOwned ? customerHomeDir("xonotic-servers", ctx) : HOST_HOME, ".xonotic", "data");
      fs.mkdirSync(dir, { recursive: true });
      const cfg = path.join(dir, "server.cfg");
      if (!fs.existsSync(cfg)) fs.writeFileSync(cfg, "// PlayBound: settings are passed on the command line.\n", "utf8");
    },
    spawnEnv: (port, ctx) => ctx.identityProfile === "xonotic-unix-v1" ? {} : isolatedHomeEnv("xonotic-servers")(port, ctx),
    args: (port, ctx) => [
      "+port",
      String(port),
      "+hostname",
      ctx.name,
      "+sv_public",
      ctx.managed ? "1" : "0",
      ...(ctx.rconPassword ? ["+set", "rcon_secure", "0", "+set", "rcon_password", ctx.rconPassword] : []),
      "+maxplayers",
      String(ctx.managed ? managedPlayerLimit(ctx) : settingNumber("xonotic", ctx, "maxplayers", 8, 2, 64)),
      // gametype takes effect on the first map load, which follows the command line.
      "+gametype",
      settingToken("xonotic", ctx, "gametype", "dm"),
      ...(settingNumber("xonotic", ctx, "fraglimit_override", -1, -1, 100000) !== -1
        ? ["+set", "fraglimit_override", String(settingNumber("xonotic", ctx, "fraglimit_override", -1, -1, 100000))]
        : []),
      ...(settingNumber("xonotic", ctx, "timelimit_override", -1, -1, 100000) !== -1
        ? ["+set", "timelimit_override", String(settingNumber("xonotic", ctx, "timelimit_override", -1, -1, 100000))]
        : []),
      // minplayers: bots join until this many are playing, and leave as people join.
      ...(botFillCount("xonotic", ctx) !== null ? ["+set", "bot_join_empty", "1", "+set", "minplayers", String(botFillCount("xonotic", ctx))] : []),
      "+map",
      ctx?.settings?.map || "stormkeep",
    ],
  },
  "star-wars-jedi-knight-ii": outcastRecipe(GAMES_ROOT),
  openarena: {
    // Quake 3 engine, same as ET: takes rcon on its own UDP port. index.js
    // generates a per-room password when a recipe declares this.
    rcon: "quake3",
    portStart: 27960,
    portEnd: 27980,
    protocol: "udp",
    binaries: gameBin("openarena", ["openarena-server"]),
    args: (port, ctx) => [
      // Preserve the distro wrapper's OpenArena data/protocol contract when
      // the reviewed managed installation executes ioq3ded directly.
      "+set", "com_basegame", "baseoa",
      "+set", "fs_basepath", "/usr/lib/openarena-server",
      "+set", "com_homepath", ".openarena",
      "+set", "com_legacyprotocol", "71",
      "+set", "com_protocol", "71",
      "+set", "cl_motd", "0",
      "+set",
      "dedicated",
      "1",
      "+set",
      "net_port",
      String(port),
      "+set",
      "sv_hostname",
      ctx.name,
      "+set",
      "sv_master1",
      '""',
      ...(ctx.rconPassword ? ["+set", "rconpassword", ctx.rconPassword] : []),
      ...(ctx.managed ? ["+set", "sv_maxclients", String(managedPlayerLimit(ctx))] : openArenaStartupArgs(ctx.settings)),
      // bot_minplayers tops the game up with bots and kicks one per person who joins.
      ...(botFillCount("openarena", ctx) !== null
        ? ["+set", "bot_enable", "1", "+set", "bot_minplayers", String(botFillCount("openarena", ctx))]
        : []),
      // Without a map the engine opens its socket but never starts a game:
      // clients cannot join and it ignores status queries. Must come last.
      "+map",
      "oa_dm1",
    ],
  },
  triplea: {
    portStart: 3303,
    portEnd: 3323,
    protocol: "tcp",
    startupGraceMs: 5000,
    binaries: ["/opt/playbound-host/jre/temurin-25/bin/java"],
    resolveBinary: () => fs.existsSync(path.join(GAMES_ROOT, "triplea/bin/game-headless.jar")) ? firstExisting(["/opt/playbound-host/jre/temurin-25/bin/java"]) : null,
    args: (_port,ctx) => ["-server", ...(ctx?.customerOwned?[`-Duser.home=${customerHomeDir("triplea-servers",ctx)}`]:[]), "-Xmx512M", "-Djava.awt.headless=true", "-jar", path.join(GAMES_ROOT, "triplea/bin/game-headless.jar"), "-Ptriplea.server=true", "-Ptriplea.server.password="],
    cwd: (_port,ctx) => ctx?.customerOwned?customerHomeDir("triplea-servers",ctx):path.join(GAMES_ROOT, "triplea"),
    prepareSpawn: async (_port,ctx) => {
      fs.mkdirSync(path.join(ctx?.customerOwned?customerHomeDir("triplea-servers",ctx):path.join(GAMES_ROOT,"triplea"), "downloadedMaps"), { recursive: true });
    },
    spawnEnv: (port,ctx) => ctx?.identityProfile==="triplea-unix-v1"?{}:({
      ...isolatedHomeEnv("triplea-servers")(port,ctx),
      BOT_COMMENT: "automated_host",
      BOT_NAME: `Bot_PB_${port}`,
      BOT_PORT: String(port),
      BOT_LOBBY_URI: "https://prod.triplea-game.org",
      MAPS_FOLDER: path.join(ctx?.customerOwned?customerHomeDir("triplea-servers",ctx):path.join(GAMES_ROOT,"triplea"), "downloadedMaps"),
    }),
  },
  "0-ad": {
    portStart: 20595,
    // Pyrogenesis exposes no supported CLI override for its host port.
    portEnd: 20595,
    protocol: "udp",
    binaries: [path.join(GAMES_ROOT, "0ad", "pyrogenesis"), ...gameBin("0-ad", ["pyrogenesis", "0ad"])],
    args: (_port, ctx) => [
      `-autostart=${settingToken("0-ad", ctx, "map", "random/mainland")}`,
      "-autostart-host",
      `-autostart-host-players=${Math.max(2, Math.min(ctx.managed ? managedPlayerLimit(ctx, 8) : settingNumber("0-ad", ctx, "maxPlayers", 8, 2, 8), 8))}`,
      "-autostart-playername=PlayBound Server",
      "-autostart-seed=-1",
      "-autostart-nonvisual",
      "-quickstart",
      "-nosound",
    ],
    startupReadyTimeoutMs: 30_000,
  },
  bombsquad: {
    resolveBinary: (candidates,ctx)=>ctx?.identityProfile==="bombsquad-unix-v1"?firstExisting([path.join(GAMES_ROOT,"bombsquad/runtime/dist/bombsquad_headless")]):firstExisting(candidates),
    portStart: 43210,
    portEnd: 43230,
    protocol: "udp",
    shutdownSignalGraceMs: 5000,
    binaries: gameBin("bombsquad", ["run-server", "bombsquad_server"]),
    prepareSpawn: async () => {
      const basePy = path.join(
        GAMES_ROOT,
        "bombsquad",
        ...(fs.existsSync(path.join(GAMES_ROOT, "bombsquad", "runtime")) ? ["runtime", "dist"] : ["dist"]),
        "ba_data",
        "python",
        "efro",
        "dataclassio",
        "_base.py"
      );
      if (fs.existsSync(basePy)) {
        try {
          let content = await fs.promises.readFile(basePy, "utf8");
          if (
            content.includes("from typing import TYPE_CHECKING, get_args") &&
            !content.includes("from typing import TYPE_CHECKING, Any, get_args")
          ) {
            content = content.replace(
              "from typing import TYPE_CHECKING, get_args",
              "from typing import TYPE_CHECKING, Any, get_args"
            );
            await fs.promises.writeFile(basePy, content, "utf8");
          }
        } catch (err) {
          console.warn("[bombsquad] could not patch _base.py:", err);
        }
      }
    },
    args: (port, ctx) => [
      String(port),
      ctx.name || "PlayBound Party",
      String(Math.min(ctx.managed ? managedPlayerLimit(ctx, 8) : Number(ctx.maxPlayers) || 8, 8)),
      ctx.partyId,
    ],
  },
  "wolfenstein-enemy-territory": {
    resolveBinary: (candidates, ctx) => ctx?.identityProfile === "wolfenstein-enemy-territory-unix-v1"
      ? firstExisting([path.join(GAMES_ROOT, "wolfenstein-enemy-territory", "etlded.x86_64")])
      : firstExisting(candidates),
    /*
     * Omni-bot's MaxBots is "total players": it adds bots up to N and kicks one
     * for each person who joins. Sent over rcon after start because the
     * command only exists once the bot library has loaded.
     */
    afterStartCommands: (ctx) => {
      const n = botFillCount("wolfenstein-enemy-territory", ctx);
      return n ? [`bot maxbots ${n}`] : [];
    },
    portStart: 27950,
    portEnd: 27959,
    protocol: "udp",
    startupGraceMs: 3000,
    // Quake 3 engine: takes rcon on its own UDP port. index.js generates a
    // per-room password and passes it in ctx for the args below.
    rcon: "quake3",
    binaries: gameBin("wolfenstein-enemy-territory", [
      "etlded",
      "etlded.x86_64",
      "etl.x86_64.ded",
    ]),
    args: (port, ctx) => {
      const gameDir = path.join(GAMES_ROOT, "wolfenstein-enemy-territory");
      const homePath = path.join(ET_HOME_ROOT, ctx.partyId.slice(-16) || "default");
      return [
        "+set",
        "fs_basepath",
        gameDir,
        "+set",
        "fs_homepath",
        homePath,
        "+set",
        "dedicated",
        "2",
        "+set",
        "net_port",
        String(port),
        "+set",
        "sv_hostname",
        ctx.name,
        "+set",
        "sv_master1",
        '""',
        "+set",
        "sv_pure",
        "0",
        /*
         * Omni-bot ships with ET: Legacy (legacy/omni-bot). Enabled only when a
         * bot fill is asked for; its MaxBots ("total players") is then set by
         * afterStartCommands once the bot library has loaded with the map.
         */
        "+set",
        "omnibot_enable",
        botFillCount("wolfenstein-enemy-territory", ctx) ? "1" : "0",
        ...(botFillCount("wolfenstein-enemy-territory", ctx)
          ? ["+set", "omnibot_path", path.join(gameDir, "legacy", "omni-bot")]
          : []),
        /*
         * Only what the host actually chose. An unset value is left to the
         * engine rather than pinned to whatever number this file believes the
         * default is — a room nobody has touched still starts exactly as it
         * always did.
         */
        ...(ctx.rconPassword ? ["+set", "rconpassword", ctx.rconPassword] : []),
        ...(ctx.managed || etStartupSettings(ctx.settings).sv_maxclients !== undefined
          ? ["+set", "sv_maxclients", String(ctx.managed ? managedPlayerLimit(ctx) : etStartupSettings(ctx.settings).sv_maxclients)]
          : []),
        "+exec",
        "et-playbound.cfg",
        "+map",
        "oasis",
      ];
    },
    prepareSpawn: async (_port, ctx) => {
      const homePath = path.join(ET_HOME_ROOT, ctx.partyId.slice(-16) || "default");
      fs.mkdirSync(ET_HOME_ROOT, { recursive: true });
      fs.mkdirSync(homePath, { recursive: true });
    },
  },
  "team-fortress-2": {
    // Source RCON over TCP on the game port.
    rcon: "source",
    portStart: 27015,
    portEnd: 27025,
    protocol: "udp",
    identityStartupReadyTimeoutMs: 900_000,
    // TF2's game libraries are 64-bit only now; the 32-bit srcds_run dies on
    // "Could not load: replay_srv.so".
    binaries: gameBin("team-fortress-2", ["srcds_run_64", "srcds_linux64"]),
    // Open Fortress requires the older SDK's 32-bit engine and its own mod.
    // The current 64-bit TF2 server is not a compatible fallback.
    resolveBinary: (candidates, ctx) => ctx?.editionSlug === "open-fortress" ? null : ctx?.identityProfile==="team-fortress-2-unix-v1"?firstExisting([path.join(GAMES_ROOT,"team-fortress-2","srcds_linux64")]):firstExisting(candidates),
    // Without ~/.steam/sdk64/steamclient.so the server falls back to LAN-only
    // mode, which internet clients cannot join. The install doesn't ship a
    // 64-bit copy; copy steamcmd's linux64/steamclient.so into linux64/.
    prepareSpawn: async (_port, ctx) => {
      const sdk = path.join(ctx?.customerOwned ? customerHomeDir("team-fortress-2-servers", ctx) : HOST_HOME, ".steam", "sdk64");
      const target = path.join(GAMES_ROOT, "team-fortress-2", "linux64", "steamclient.so");
      const link = path.join(sdk, "steamclient.so");
      if (!fs.existsSync(target) || fs.existsSync(link)) return;
      fs.mkdirSync(sdk, { recursive: true });
      fs.symlinkSync(target, link);
    },
    spawnEnv: (port,ctx)=>ctx?.identityProfile==="team-fortress-2-unix-v1"?{}:isolatedHomeEnv("team-fortress-2-servers")(port,ctx),
    startupReadyTimeoutMs: 60_000,
    args: (port, ctx) => [
      "-game",
      "tf",
      "-dedicated",
      // srcds_run's own crash loop would hide failures from the agent.
      "-norestart",
      // Without this srcds binds the hostname's address (127.0.1.1 on the
      // VPS): players cannot reach it and local queries go unanswered.
      "+ip",
      "0.0.0.0",
      "+map",
      settingToken("team-fortress-2", ctx, "map", "ctf_2fort"),
      "+maxplayers",
      String(ctx.managed ? Math.min(32, managedPlayerLimit(ctx)) : settingNumber("team-fortress-2", ctx, "maxplayers", 24, 2, 32)),
      // A launch option, not a console command: "+port" was ignored
      // ("Unknown command") and srcds fell back to its default port.
      "-port",
      String(port),
      "+hostname",
      // srcds re-splits its command line on spaces, which cut every name to its
      // first word ("PB probe" became "PB"). Quoted, it survives intact.
      `"${String(ctx.name || "PlayBound.club Party").replace(/"/g, "'")}"`,
      ...(ctx.rconPassword ? ["+rcon_password", ctx.rconPassword] : []),
      // "fill" mode: the quota counts humans, so each person who joins replaces a bot.
      ...(botFillCount("team-fortress-2", ctx) !== null
        ? ["+tf_bot_join_after_player", "0", "+tf_bot_quota_mode", "fill", "+tf_bot_quota", String(botFillCount("team-fortress-2", ctx))]
        : []),
    ],
  },
  "counter-strike-2": {
    identityStartupReadyTimeoutMs: 900_000,
    resolveBinary: (candidates,ctx)=>ctx?.identityProfile==="counter-strike-2-unix-v1"?firstExisting([path.join(GAMES_ROOT,"counter-strike-2","game/bin/linuxsteamrt64/cs2")]):firstExisting(candidates),
    // Source RCON over TCP on the game port; -usercon enables it on Linux.
    rcon: "source",
    portStart: 27030,
    portEnd: 27040,
    protocol: "udp",
    binaries: [
      path.join(GAMES_ROOT, "counter-strike-2", "game", "cs2.sh"),
      path.join(GAMES_ROOT, "counter-strike-2", "game", "bin", "linuxsteamrt64", "cs2"),
      path.join(GAMES_ROOT, "counter-strike-2", "cs2.sh"),
      path.join(GAMES_ROOT, "counter-strike-2", "cs2"),
      path.join(GAMES_ROOT, "counter-strike-2", "run-server"),
      path.join(GAMES_ROOT, "cs2", "game", "cs2.sh"),
      path.join(GAMES_ROOT, "cs2", "game", "bin", "linuxsteamrt64", "cs2"),
      path.join(GAMES_ROOT, "cs2", "cs2.sh"),
      path.join(GAMES_ROOT, "cs2", "cs2"),
      path.join(GAMES_ROOT, "cs2", "run-server"),
      path.join(GAMES_ROOT, "counterstrike2", "game", "cs2.sh"),
      path.join(GAMES_ROOT, "counterstrike2", "game", "bin", "linuxsteamrt64", "cs2"),
      path.join(GAMES_ROOT, "counterstrike2", "cs2.sh"),
      path.join(GAMES_ROOT, "counterstrike2", "cs2"),
      path.join(GAMES_ROOT, "csgo", "game", "cs2.sh"),
      path.join(GAMES_ROOT, "csgo", "game", "bin", "linuxsteamrt64", "cs2"),
      path.join(GAMES_ROOT, "csgo", "cs2.sh"),
      path.join(GAMES_ROOT, "csgo", "cs2"),
      path.join(GAMES_ROOT, "csgo", "srcds_run"),
      path.join(GAMES_ROOT, "csgo", "srcds_linux"),
      path.join(HOST_HOME, "cs2", "game", "cs2.sh"),
      path.join(HOST_HOME, "cs2", "game", "bin", "linuxsteamrt64", "cs2"),
      path.join(HOST_HOME, "counter-strike-2", "game", "cs2.sh"),
      path.join(HOST_HOME, "counter-strike-2", "game", "bin", "linuxsteamrt64", "cs2"),
      path.join(HOST_HOME, ".steam", "steam", "steamapps", "common", "Counter-Strike Global Offensive", "game", "cs2.sh"),
      path.join(HOST_HOME, ".steam", "steamapps", "common", "Counter-Strike Global Offensive", "game", "cs2.sh"),
      path.join(HOST_HOME, "Steam", "steamapps", "common", "Counter-Strike Global Offensive", "game", "cs2.sh"),
      "/home/steam/cs2/game/cs2.sh",
      "/home/steam/counter-strike-2/game/cs2.sh",
      "/home/steam/.steam/steam/steamapps/common/Counter-Strike Global Offensive/game/cs2.sh",
      "/home/steam/Steam/steamapps/common/Counter-Strike Global Offensive/game/cs2.sh",
      ...gameBin("counter-strike-2", ["game/cs2.sh", "game/bin/linuxsteamrt64/cs2", "cs2.sh", "cs2", "srcds_run", "srcds_linux"]),
      ...gameBin("cs2", ["game/cs2.sh", "game/bin/linuxsteamrt64/cs2", "cs2.sh", "cs2", "srcds_run", "srcds_linux"]),
      ...gameBin("counterstrike2", ["game/cs2.sh", "game/bin/linuxsteamrt64/cs2", "cs2.sh", "cs2", "srcds_run", "srcds_linux"]),
      ...gameBin("csgo", ["game/cs2.sh", "game/bin/linuxsteamrt64/cs2", "cs2.sh", "cs2", "srcds_run", "srcds_linux"]),
    ],
    cwd: () => {
      const b = resolveRecipe("counter-strike-2")?.binary || "";
      if (b.includes("/game/") || b.includes("\\game\\")) {
        const idx = b.search(/[/\\]game[/\\]/);
        if (idx !== -1) return b.slice(0, idx + 5);
      }
      return b ? path.dirname(b) : path.join(GAMES_ROOT, "counter-strike-2");
    },
    /*
     * gamemode_competitive.cfg runs on every map load and sets bot_quota 1 in
     * "competitive" mode, overriding the command line. The engine then execs
     * gamemode_competitive_server.cfg, the official override hook, so the bot
     * fill goes there. The file is shared by every CS2 room on the box: the
     * most recent room started with a bot fill sets it.
     */
    prepareSpawn: async (_port, ctx) => {
      const bots = botFillCount("counter-strike-2", ctx);
      if (bots === null) return;
      const dir = path.join(recipes["counter-strike-2"].cwd(), "csgo", "cfg");
      if (!fs.existsSync(dir)) return;
      fs.writeFileSync(
        path.join(dir, "gamemode_competitive_server.cfg"),
        `// Written by PlayBound: bot fill (bots leave as people join).\nbot_join_after_player 0\nbot_quota_mode fill\nbot_quota ${bots}\n`,
        "utf8"
      );
    },
    args: (port, ctx) => [
      "-dedicated",
      // Without +ip the RCON listener never opens (the game socket does, on UDP).
      ...(ctx.rconPassword ? ["-usercon", "+ip", "0.0.0.0", "+rcon_password", ctx.rconPassword] : []),
      "+map",
      settingToken("counter-strike-2", ctx, "map", "de_dust2"),
      "-port",
      String(port),
      "-maxplayers",
      String(ctx.managed ? managedPlayerLimit(ctx) : settingNumber("counter-strike-2", ctx, "maxplayers", 16, 2, 64)),
      "+hostname",
      ctx.name || "PlayBound.Club Community Server",
      // "fill" mode: the quota counts humans, so each person who joins replaces a bot.
      ...(botFillCount("counter-strike-2", ctx) !== null
        ? ["+bot_join_after_player", "0", "+bot_quota_mode", "fill", "+bot_quota", String(botFillCount("counter-strike-2", ctx))]
        : []),
    ],
  },
  unvanquished: {
    portStart: 27965,
    portEnd: 27975,
    protocol: "udp",
    binaries: gameBin("unvanquished", ["daemonded", "daemon-ded", "unvanquished-server"]),
    /*
     * A room of its own, or the second one is not a server at all.
     *
     * The Dæmon engine treats one homepath as one instance: a second daemonded
     * started against the same homepath finds the first, forwards its command
     * line to it and exits 0 — "Existing instance found | Forwarding commands
     * to existing instance". Nothing binds, so the room times out waiting for a
     * port while the process it was meant to be reports success.
     *
     * A per-party homepath makes each room its own instance. The paks live in
     * the default homepath, so they have to be handed back explicitly or the
     * new instance starts with no game data — hence the pakpaths below.
     */
    prepareSpawn: async (_port, ctx) => {
      fs.mkdirSync(unvanquishedHome(ctx), { recursive: true });
    },
    args: (port, ctx) => [
      /*
       * Every "-option" must precede every "+command" — the engine stops
       * reading options at the first "+", so an interleaved list silently
       * loses the ones after it.
       */
      "-homepath",
      unvanquishedHome(ctx),
      ...unvanquishedPakPathArgs(),
      /*
       * `-set`, not `+set`: net_port is read when the network opens, before
       * any "+" command runs. As `+set net_port` the server came up on the
       * default 27960 while the agent waited on the allocated port, timed
       * out, and every retry then hit "Existing instance found".
       */
      "-set",
      "net_port",
      String(port),
      "-set",
      "sv_hostname",
      ctx.name || "PlayBound.club Party",
      "-set",
      "sv_maxclients",
      String(ctx.managed ? managedPlayerLimit(ctx) : settingNumber("unvanquished", ctx, "sv_maxclients", 20, 2, 64)),
      // Per team, and the engine's own fill: bots step aside as people join.
      ...(botFillCount("unvanquished", ctx) !== null
        ? ["-set", "g_bot_defaultFill", String(Math.floor(botFillCount("unvanquished", ctx) / 2))]
        : []),
      // Only campaign rooms get a password. Their seats are checked through it.
      ...(ctx.rconPassword ? ["-set", "rcon.server.password", ctx.rconPassword] : []),
      "+map",
      settingToken("unvanquished", ctx, "map", "plat23"),
    ],
    /* Loading plat23 from cold paks is well past the ten-second default. */
    startupReadyTimeoutMs: 45_000,
  },
  "battle-for-wesnoth": {
    portStart: 15000,
    portEnd: 15020,
    protocol: "tcp",
    /*
     * Versioned name first, because Wesnoth multiplayer does not cross a
     * series boundary. The box can end up with both series installed — the
     * install script falls back to 1.16 when the 1.18 package is unavailable —
     * and an unversioned `wesnothd` says nothing about which one it is. Our
     * clients install 1.18, so that is the one to reach for.
     */
    binaries: gameBin("battle-for-wesnoth", [
      "wesnothd-1.18",
      "wesnothd",
      "wesnoth-server",
      "wesnothd-1.16",
      "wesnoth",
    ]),
    /*
     * `-c` is not optional here, whatever the manpage says about defaults.
     *
     * wesnothd's `versions_accepted` "defaults to the corresponding wesnoth
     * version" — its own, exactly. So a 1.18.5 server turns away a 1.18.7
     * client over a point release, and the room comes up with nobody able to
     * join it. install.sh writes a config next to this that widens it to the
     * series; without the file wesnothd falls back to that exact-match default
     * and Wesnoth breaks the same way Warzone did.
     */
    args: (port, _ctx, binary) => {
      const cfg = path.join(GAMES_ROOT, "battle-for-wesnoth", "wesnothd.cfg");
      const config = fs.existsSync(cfg) ? ["-c", cfg] : [];
      // If the GUI client binary is symlinked, pass -s to run in dedicated server mode
      if (binary && (binary.endsWith("/wesnoth") || binary === "wesnoth")) {
        return ["-s", ...config, "-p", String(port)];
      }
      return [...config, "-p", String(port)];
    },
  },
  veloren: {
    portStart: 14004, portEnd: 14023, portStride: 2, portSpan: 2, // private rooms reserve the adjacent loopback API port
    protocol: "both",
    shutdownCommand: "shutdown immediate\n",
    shutdownGraceMs: 20_000,
    shutdownSignalGraceMs: 20_000,
    binaries: gameBin("veloren", ["runtime/veloren-server-cli", "veloren-server-cli", "veloren-server"]),
    resolveBinary: () => {
      const root = path.join(GAMES_ROOT, "veloren");
      // A broken managed package must fail rather than mix its assets with a
      // legacy engine. runtime is promoted as one complete directory.
      return fs.existsSync(path.join(root, "runtime"))
        ? firstExisting([path.join(root, "runtime", "veloren-server-cli")])
        : firstExisting(gameBin("veloren", ["veloren-server-cli", "veloren-server"]));
    },
    args: () => [],
    cwd: (_port,ctx) => ctx?.customerOwned?customerHomeDir("veloren-servers",ctx):path.join(GAMES_ROOT, "veloren"),
    spawnEnv: (port,ctx) => ctx?.identityProfile==="veloren-unix-v1"?{}:({
      ...isolatedHomeEnv("veloren-servers")(port,ctx),
      SDL_VIDEODRIVER: "dummy",
      SDL_AUDIODRIVER: "dummy",
      // Upstream otherwise saves beside the executable, inside runtime. Keep
      // worlds/configuration outside both update and rollback directories.
      VELOREN_USERDATA: ctx?.customerOwned ? path.join(customerHomeDir("veloren-servers",ctx),"userdata") : path.join(GAMES_ROOT, "veloren", "userdata"),
      VELOREN_ASSETS: path.join(GAMES_ROOT, "veloren", ...(fs.existsSync(path.join(GAMES_ROOT, "veloren", "runtime")) ? ["runtime", "assets"] : ["assets"])),
    }),
    /*
     * Patch max_players in settings.ron for managed community servers.
     *
     * Veloren reads max_players from its own settings.ron and has no
     * command-line override, so community hosting must patch the file before
     * spawn. The file is in RON format (Rusty Object Notation) and the
     * max_players field is a plain integer inside the top-level parentheses.
     */
    prepareSpawn: async (_port, ctx) => {
      if (!ctx.managed) return;
      const userdata=ctx?.customerOwned?path.join(customerHomeDir("veloren-servers",ctx),"userdata"):path.join(GAMES_ROOT,"veloren","userdata");
      const cliSettings = path.join(userdata, "server-cli", "settings.ron");
      fs.mkdirSync(path.dirname(cliSettings), { recursive: true });
      try {
        // The recovered process has no stdin pipe. New default configurations
        // must therefore also accept SIGTERM and finish within the agent grace.
        fs.writeFileSync(cliSettings, "(shutdown_signals:[SIGTERM],update_shutdown_grace_period_secs:0,)\n", { flag: "wx", mode: 0o600 });
      } catch (error) { if (error.code !== "EEXIST") throw error; }
      const limit = managedPlayerLimit(ctx, 16);
      const settingsPath = path.join(userdata, "server", "server_config", "settings.ron");
      try {
        let content = fs.readFileSync(settingsPath, "utf8");
        if (/max_players\s*:/.test(content)) {
          content = content.replace(/max_players\s*:\s*\d+/, `max_players: ${limit}`);
        } else {
          // Insert just before the closing parenthesis if the field is absent.
          content = content.replace(/\)\s*$/, `    max_players: ${limit},\n)`);
        }
        fs.writeFileSync(settingsPath, content, "utf8");
      } catch { /* settings.ron missing or unwritable — server keeps its built-in default */ }
    },
    /*
     * Veloren generates a world before it listens.
     *
     * Civilisation placement alone logs for tens of seconds on a VPS, and the
     * ten-second default killed every room mid-worldgen and reported it as a
     * server that would not bind. Three minutes is long enough for a cold
     * generation and still bounded.
     */
    startupReadyTimeoutMs: 180_000,
  },
  freedoom: {
    portStart: 10666,
    portEnd: 10686,
    protocol: "udp",
    binaries: gameBin("freedoom", [
      "odasrv",
      "odamex-server",
      "zandronum-server",
      "chocolate-server",
      "chocolate-doom-server",
      "crispy-server",
      "prboom-plus-game-server",
    ]),
    /*
     * Doom source ports are not interchangeable on the wire.
     *
     * The binaries list is a search path, and taking the first one that exists
     * meant a Zandronum client — the default Freedoom edition — being handed an
     * Odamex server. The client connects, the handshake never completes, and it
     * sits on "connecting to <ip>" forever with nothing logged anywhere. An
     * incompatible server is worse than no server: no server says so.
     *
     * So the edition picks the engine, and a missing match is a clear failure
     * rather than a silent one.
     */
    resolveBinary: (_candidates, ctx) => {
      const edition = String(ctx?.editionSlug || "").toLowerCase();
      if (edition.includes("odamex")) {
        // Legacy installs can alias odasrv to chocolate-server. A filename
        // alias does not make incompatible Doom network protocols compatible.
        return gameBin("freedoom", ["odasrv", "odamex-server"]).find(filename => {
          try {
            fs.accessSync(filename, fs.constants.X_OK);
            return fs.statSync(filename).isFile() && /^(?:odasrv|odamex-server)(?:\.exe)?$/i.test(path.basename(fs.realpathSync(filename)));
          }
          catch { return false; }
        }) || null;
      }
      if (edition.includes("chocolate") || edition.includes("crispy")) {
        return firstExisting(
          gameBin("freedoom", ["chocolate-server", "chocolate-doom-server", "crispy-server"])
        );
      }
      // An omitted edition is the legacy Zandronum default. Explicit client
      // engines must never silently connect to an incompatible server.
      if (edition && edition !== "zandronum") return null;
      return firstExisting(gameBin("freedoom", ["zandronum-server"]));
    },
    spawnEnv: () => ({
      SDL_VIDEODRIVER: "dummy",
      SDL_AUDIODRIVER: "dummy",
      DOOMWADDIR: path.join(GAMES_ROOT, "freedoom"),
      DOOMWADPATH: `${path.join(GAMES_ROOT, "freedoom")}:/usr/share/games/doom:/usr/local/share/games/doom`,
    }),
    startupReadyTimeoutMs: 20_000,
    args: (port, ctx, binary) => {
      const isChoc = binary && binary.toLowerCase().includes("chocolate");
      const iwadArgs = [];
      const ed = String(ctx?.editionSlug || "").toLowerCase();
      const isPhase1 = ed.includes("phase-1") || ed.includes("phase1") || ed === "1";
      const isFreeDm = ed.includes("freedm") || ed.includes("dm");
      const iwadName = isPhase1
        ? "freedoom1.wad"
        : isFreeDm
        ? "freedm.wad"
        : "freedoom2.wad";
      const candidates = [
        path.join(GAMES_ROOT, "freedoom", iwadName),
        path.join("/usr/share/games/doom", iwadName),
        path.join("/usr/local/share/games/doom", iwadName),
        iwadName,
      ];
      const iwadPath = candidates.find((p) => fs.existsSync(p)) || iwadName;
      iwadArgs.push("-iwad", iwadPath);

      const defaultMap = isPhase1 ? "E1M1" : "MAP01";
      const startingMap = ctx?.settings?.map || defaultMap;

      if (isChoc) {
        const chocArgs = ["-port", String(port), "-servername", ctx.name || "PlayBound.club Party", ...iwadArgs];
        if (typeof ctx?.settings?.difficulty === "number" && Number.isFinite(ctx.settings.difficulty)) {
          chocArgs.push("-skill", String(ctx.settings.difficulty));
        }
        return chocArgs;
      }
      return [
        "-host",
        "-port",
        String(port),
        "+sv_hostname",
        ctx.name || "PlayBound.club Party",
        ...iwadArgs,
        "+map",
        startingMap,
        ...(ctx.managed && typeof ctx?.settings?.maxPlayers !== "number"
          ? ["+sv_maxplayers", String(managedPlayerLimit(ctx)), "+sv_maxclients", String(managedPlayerLimit(ctx))]
          : []),
        ...freedoomSettingArgs(ctx.settings),
      ];
    },
  },
  "space-station-14": {
    portStart: 1212,
    portEnd: 1222,
    protocol: "both",
    binaries: gameBin("space-station-14", ["Robust.Server", "SS14.Server"]),
    startupReadyTimeoutMs: 180_000,
    resolveBinary: (candidates, ctx) => fs.existsSync(path.join(GAMES_ROOT,"space-station-14/runtime"))
      ? firstExisting([path.join(spaceStation14Paths(GAMES_ROOT,HOST_HOME,ctx).runtime,"Robust.Server")]) : firstExisting(candidates),
    cwd: (_port,ctx) => spaceStation14Paths(GAMES_ROOT,HOST_HOME,ctx).runtime,
    prepareSpawn: async (_port,ctx) => prepareSpaceStation14Data(spaceStation14Paths(GAMES_ROOT,HOST_HOME,ctx),HOST_HOME,ctx?.customerOwned),
    spawnEnv: (_port,ctx) => ctx?.identityProfile==="space-station-14-unix-v1"?{}:({DOTNET_ROOT:"/usr/lib/dotnet",...(ctx?.customerOwned?{HOME:spaceStation14Paths(GAMES_ROOT,HOST_HOME,ctx).home}:{})}),
    // RobustToolbox takes any CVar as --cvar name=value, overriding both its
    // defaults and the config file, so nothing has to be written to disk.
    args: (port, ctx) => [
      "--cvar", `net.port=${port}`,
      "--data-dir", spaceStation14Paths(GAMES_ROOT,HOST_HOME,ctx).data,
      "--config-file", spaceStation14Paths(GAMES_ROOT,HOST_HOME,ctx).config,
      "--cvar", `log.path=${path.join(spaceStation14Paths(GAMES_ROOT,HOST_HOME,ctx).data,"logs")}`,
      "--cvar", `game.hostname=${String(ctx?.name || "PlayBound Community Server").replace(/[\r\n\0]/g," ").slice(0,80)}`,
      /*
       * The HTTP status/info endpoint defaults to *:1212 whatever the game
       * port is, and the SS14 launcher connects through it. Bind it to the
       * room's own port (TCP) so rooms off 1212 are reachable and queryable.
       */
      "--cvar",
      `status.bind=*:${port}`,
      ...flagArgs(acceptedSettingsFor("space-station-14", ctx && ctx.settings), {
        "game.soft_max_players": (v) => ["--cvar", `game.soft_max_players=${v}`],
        "game.lobbyenabled": (v) => ["--cvar", `game.lobbyenabled=${v}`],
      }),
    ],
  },
  /*
   * No zero-k recipe. It used to pass --port and --headless to
   * spring-dedicated, which accepts neither: that server takes a start script
   * file and reads its port from HostPort inside it. Zero-K is played through
   * its own lobby over the party overlay instead — see the note in
   * src/lib/gameHost/catalog.ts.
   */
  flightgear: {
    portStart: 5000,
    portEnd: 5010,
    portStride: 2,
    portSpan: 2,
    protocol: "both", // UDP gameplay and TCP status must both be reserved.
    binaries: gameBin("flightgear", ["fgms"]),
    // Keep the supervised PID alive, reserve the read-only query port, and
    // disable fgms's separate unused native administration listener.
    args: (port) => ["-p", String(port), "-a", String(port + 1), "-b", "0", "-d"],
  },
  openhv: {
    spawnEnv: (port,ctx)=>ctx?.identityProfile==="openhv-unix-v1"?{}:isolatedHomeEnv("openhv-servers")(port,ctx),
    portStart: 1255,
    portEnd: 1270,
    protocol: "tcp",
    binaries: gameBin("openhv", ["OpenHV.Server", "openhv-server", "OpenRA.Server"]),
    args: (port, ctx, binary) => [
      ...appImageServerArgs(binary),
      "Game.Mod=hv",
      `Server.Name=${ctx.name || "PlayBound.club Party"}`,
      `Server.ListenPort=${port}`,
      `Server.AdvertiseOnline=${ctx.managed ? "True" : "False"}`,
      `Server.EnableSingleplayer=${acceptedSettingsFor("openhv", ctx?.settings)["Server.EnableSingleplayer"] === true ? "True" : "False"}`,
      `Server.LockBots=${acceptedSettingsFor("openhv", ctx?.settings)["Server.LockBots"] === true ? "True" : "False"}`,
      "Server.OrderLatency=5",
    ],
    startupReadyTimeoutMs: 30_000,
  },
  "re-volt-rvgl": {
    portStart: 2310,
    portEnd: 2330,
    protocol: "udp",
    binaries: gameBin("re-volt-rvgl", ["rvgl.64", "rvgl.32", "rvgl", "rvgl.exe", "rvgl-server"]),
    resolveBinary: (candidates) => firstExisting(candidates) && fs.existsSync("/usr/bin/xvfb-run")
      ? "/usr/bin/xvfb-run" : null,
    prepareSpawn: () => fs.mkdirSync("/var/lib/playbound-host/rvgl-displays", { recursive: true, mode: 0o700 }),
    args: (port, ctx, binary) => {
      const realBin = firstExisting(gameBin("re-volt-rvgl", ["rvgl.64", "rvgl.32", "rvgl", "rvgl.exe", "rvgl-server"]));
      const baseArgs = [
        "-lobby",
        "-profile", "PlayBound",
        "-serverport",
        String(port),
        "-nosound",
        "-window", "640", "480",
      ];
      if (binary && binary.endsWith("xvfb-run") && realBin) {
        return ["-n", String(port), "-f", `/var/lib/playbound-host/rvgl-displays/${port}.xauth`,
          "-s", "-screen 0 640x480x24 -nolisten tcp", realBin, ...baseArgs];
      }
      return baseArgs;
    },
    cwd: () => path.join(GAMES_ROOT, "re-volt-rvgl"),
    spawnEnv: () => ({ ALSOFT_DRIVERS: "null", SDL_AUDIODRIVER: "dummy" }),
  },
};

/*
 * Paid Dedicated plan games live in dedicatedRecipes.js. They are merged here
 * so the agent, its tests and the health report treat them like any recipe,
 * but a slug can never shadow an existing one.
 */
for (const [slug, recipe] of Object.entries(createDedicatedRecipes({
  fs, path, execFile: execFileAsync, GAMES_ROOT, HOST_HOME, gameBin, firstExisting, managedPlayerLimit, customerHomeDir, isolatedHomeEnv, settingToken, settingNumber,
}))) {
  if (recipes[slug]) throw new Error(`dedicated recipe "${slug}" collides with an existing recipe`);
  recipes[slug] = recipe;
}

recipes["0ad"] = recipes["0-ad"];
recipes["openmohaa"] = recipes["medal-of-honor-allied-assault"];
recipes["cs2"] = recipes["counter-strike-2"];
recipes["counterstrike2"] = recipes["counter-strike-2"];
recipes["csgo"] = recipes["counter-strike-2"];

// Only the UID helper can start these rooms. Staging overrides retain loopback-only recipes.
recipes["monster-hunter-frontier"] = frontierRecipe;
const privateRecipes = managedRecipes(GAMES_ROOT);
for (const slug of ["valheim", "rust", "7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded"]) if (recipes[slug]) delete privateRecipes[slug];
Object.assign(recipes, privateRecipes);
recipes.firestorm = withFirestormParties(recipes.firestorm, { root: GAMES_ROOT, home: HOST_HOME, ...firestormRoom });
recipes["mechwarrior-living-legends"] = mwllRecipe({ root: GAMES_ROOT, home: HOST_HOME });
for (const [slug, party] of Object.entries(partyGameRecipes({ gamesRoot: GAMES_ROOT, home: HOST_HOME })))
  recipes[slug] = isPartyRental(slug) ? withRentals(party, recipes[slug]) : party;
if (process.env.PLAYBOUND_UT99_STAGING === "1") recipes["unreal-tournament"] = tournamentRecipe(GAMES_ROOT);
if (process.env.PLAYBOUND_OPENSPADES_STAGING === "1") recipes.openspades = openSpadesRecipe(GAMES_ROOT);
if (process.env.PLAYBOUND_SOURCE_STAGING === "1") Object.assign(recipes, sourceRecipes(GAMES_ROOT));
if (catalogTrialsEnabled) {
  Object.assign(recipes, catalogTrials(GAMES_ROOT));
  // Readiness and restart recovery use the accepted settings, not the raw
  // request. Keep the staging capacity out of the public recipe registry.
  const slug = process.env.PB_MANAGED_TRIAL;
  if (managedTrialEnabled(slug)) RECIPE_SETTING_TYPES[slug] = { maxPlayers: "number" };
}
{
  recipes["arma-3"] = createArma3Recipe({ gamesRoot: GAMES_ROOT, homeRoot: HOST_HOME, playerLimit: managedPlayerLimit });
}

export function resolveRecipe(slug, ctx) {
  const recipe = recipes[slug];
  if (!recipe) return null;
  const binary = recipe.resolveBinary
    ? recipe.resolveBinary(recipe.binaries, ctx)
    : firstExisting(recipe.binaries);
  return { recipe, binary };
}

const HOST_TITLES = {
  "0-ad": "0 A.D.",
  "0ad": "0 A.D.",
  openmohaa: "OpenMOHAA",
  "medal-of-honor-allied-assault": "Medal of Honor: Allied Assault / OpenMOHAA",
  "re-volt-rvgl": "Re-Volt (RVGL)",
  "mechwarrior-living-legends": "MechWarrior: Living Legends",
  "counter-strike-2": "Counter-Strike 2",
  cs2: "Counter-Strike 2",
  bombsquad: "BombSquad",
  freedoom: "Freedoom",
  "hurry-curry": "Hurry Curry!",
  "sonic-robo-blast-2-kart": "Sonic Robo Blast 2 Kart",
  "wolfenstein-enemy-territory": "Wolfenstein: Enemy Territory",
  ysoccer: "YSoccer",
};

/**
 * VPS dedicated binary is missing — not the party leader's local install.
 * health.games lists which recipes resolved a binary on this box.
 */
export function missingDedicatedBinaryMessage(slug, recipe, ctx) {
  const title = HOST_TITLES[slug] || slug;
  let names = [];
  if (slug === "freedoom") {
    const ed = String(ctx?.editionSlug || "").toLowerCase();
    if (ed.includes("odamex")) names = ["odamex-server"];
    else if (ed.includes("chocolate") || ed.includes("crispy")) names = ["chocolate-server"];
    else names = ["zandronum-server"];
  }
  if (!names.length) {
    names = [
      ...new Set(
        (recipe?.binaries || [])
          .map((p) => path.basename(String(p || "")))
          .filter(Boolean)
      ),
    ];
  }
  const ops = names.length
    ? ` The VPS is missing ${names.join(" or ")} — check health.games.`
    : "";
  return `PlayBound's game server does not have ${title} yet.${ops}`;
}

export function listInstalled() {
  const out = {};
  const onDemand = inventoryProbe();
  for (const slug of Object.keys(recipes)) {
    if (onDemand(recipes[slug].binaries)) {
      out[slug] = false;
      continue;
    }
    const { binary } = resolveRecipe(slug);
    out[slug] = Boolean(binary);
  }
  return out;
}

/** Binary presence plus verified-ready state (ET needs pak0 in etmain). */
export function installationRevision(binary, slug) {
  const record = slug && masterReceipt(slug);
  // A launcher (Java or a shell wrapper) may remain when Rogly evicts the
  // game. Compare the same receipt-backed component on both sides of a restore.
  if (record && (!binary || record.slug === "morrowind") && coldMaster(GAMES_ROOT, slug)) {
    return verifiedRevision(record, null);
  }
  const component = record && path.join(GAMES_ROOT, record.slug, record.relative);
  if (record && binary && (binary === component || record.relative.endsWith(".jar"))) {
    const stat = fs.statSync(component, {throwIfNoEntry:false});
    return stat ? verifiedRevision(record, stat) ?? statRevision(stat) : null;
  }
  if (!binary) return null;
  try { const s=fs.statSync(binary); return [s.ino,s.size,Math.trunc(s.mtimeMs)].join("-"); }
  catch { return null; }
}
export function listGameHostStatus() {
  const out = {};
  const onDemand = inventoryProbe();
  for (const slug of Object.keys(recipes)) {
    if (onDemand(recipes[slug].binaries)) {
      // A verified receipt is enough: the volume restores itself on first use.
      const revision = volumeRevision(slug, recipes[slug].binaries, onDemand);
      out[slug] = { installed: false, revision, ready: !recipes[slug].privateTrial &&
        Boolean(revision || (!recipes[slug].requiresVolumeReceipt && provisionableMaster(slug))), storage: "rogly" };
      continue;
    }
    const { binary } = resolveRecipe(slug);
    const hasBinary = Boolean(binary);
    let ready = hasBinary;
    if (slug === "deus-ex-goty-edition") ready = hasBinary && hxReady() && fs.existsSync("/usr/bin/wine");
    if (slug === "wolfenstein-enemy-territory" && hasBinary) {
      const gameDir = path.join(GAMES_ROOT, slug);
      const check = verifyEtLegacyReady(gameDir);
      ready = check.ok;
    }
    if (slug === "triplea" && hasBinary) {
      const runServer = path.join(GAMES_ROOT, "triplea", "run-server");
      const java25 = path.join(HOST_ROOT, "jre", "temurin-25", "bin", "java");
      ready = fs.existsSync(runServer) && fs.existsSync(java25);
    }
    if (slug === "openttd" && hasBinary) {
      const baseset = path.join(HOST_HOME, ".openttd", "baseset");
      try {
        ready =
          fs.existsSync(baseset) &&
          fs.readdirSync(baseset).some((f) => f.endsWith(".grf"));
      } catch {
        ready = false;
      }
    }
    if ((slug === "medal-of-honor-allied-assault" || slug === "openmohaa") && hasBinary) {
      ready = fs.existsSync(path.join(GAMES_ROOT, "openmohaa", "main", "Pak0.pk3"));
    }
    if (slug === "battlefield-1942-anthology" && hasBinary) {
      const root = path.join(GAMES_ROOT, slug, "mods", "bf1942");
      ready = fs.existsSync(path.join(root, "archives", "bf1942", "game.rfa")) &&
        fs.existsSync(path.join(root, "settings", "serversettings.con")) &&
        fs.existsSync(path.join(root, "settings", "maplist.con"));
    }
    if (slug === "soldier-of-fortune-platinum-edition" && hasBinary) {
      const root = path.join(GAMES_ROOT, slug);
      ready = ["openmerc/gamex86.so", "openmerc/player.so", "openmerc/zz_openmerc.pak", "base/pak0.pak"]
        .every((file) => fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile());
    }
    const archived = Boolean(coldLayout(GAMES_ROOT,slug)) || !hasBinary && Boolean(coldMaster(GAMES_ROOT,slug) || (!fs.existsSync(path.join(GAMES_ROOT,slug)) && provisionableMaster(slug)));
    out[slug] = { installed: hasBinary, revision: installationRevision(binary, slug), ready: ready || archived, ...(archived ? { storage: "rogly" } : {}) };
  }
  return out;
}
