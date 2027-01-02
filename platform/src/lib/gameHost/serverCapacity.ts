import { editionRecipes, editionRecipeSlug, knownRecipePlayerLimit } from "./playerLimits";
import { trialSampleKey } from "./stagingGames";
import { PARTY_ONLY_GAMES } from "./partyOnlyGames";

// Numeric game limits are simultaneous player slots on the supported build.
// A configured/default lobby size or the number of network clients (which can
// include spectators) is insufficient evidence. Keep operator limits separate.
type Capacity = {
  players?: number;
  managed?: number | null; // null explicitly disables a managed limit for unprovisioned servers.
  varies?: "map" | "mission" | "server" | "mode";
};
const byMap = { varies: "map" } as const;
const byServer = { varies: "server" } as const;
const configurable = { varies: "server", managed: 64 } as const;

// A value of {} means the verified limit comes solely from the host recipe
// (playerLimits.ts / stagingGames.json). See docs/server-capacity.md.
const capacities: Record<string, Capacity> = {
  "0ad": { players: 8 },
  "7-days-to-die": {},
  "alien-swarm-reactive-drop": { players: 8 },
  "aneurism-iv": { players: 60 },
  "ark-survival-ascended": {},
  "ark-survival-evolved": {},
  "arma-3": { varies: "mission" },
  "arma-cold-war-assault-remastered": { varies: "mission", managed: 64 },
  assaultcube: { players: 32 },
  barotrauma: { players: 16 },
  "battle-for-wesnoth": byMap,
  "battlefield-1942-anthology": { players: 64 },
  "battlefield-1943-reborn": { players: 64, managed: 64 },
  bombsquad: {},
  bzflag: configurable,
  "core-keeper": {}, // 8 is the default. The installed guide explicitly permits higher counts.
  "counter-strike-2": { managed: 64 },
  "counter-strike-source": { managed: 64 },
  dayz: byServer,
  "swat-4-gold-edition": { varies: "mode" },
  "monster-hunter-frontier": { varies: "server", managed: null }, // Private rentals enforce an eight-player cap.
  "mechwarrior-living-legends": { players: 32, managed: null },
  ddnet: { players: 128 },
  "deus-ex-goty-edition": { managed: 8 },
  "dont-starve-together": byServer,
  "earth-2140-trilogy": byMap,
  enshrouded: { players: 16 },
  factorio: configurable,
  firestorm: {}, // 48 is the developer’s performance target, not a hard maximum.
  "fistful-of-frags": {},
  flightgear: byServer,
  freeciv: { players: 126 },
  freedoom: { players: 64 },
  "goldeneye-source": { players: 32 },
  hedgewars: { players: 8 },
  "hurry-curry": byServer,
  hypersomnia: configurable,
  luanti: configurable,
  "medal-of-honor-allied-assault": { players: 64 },
  mindustry: configurable,
  minecraft: byServer,
  "minecraft-java": byServer,
  "minecraft-bedrock": byServer,
  morrowind: { managed: 64 },
  necesse: { players: 250 },
  "no-more-room-in-hell": { players: 8 },
  "open-fortress": {},
  openarena: { players: 64 },
  openhv: byMap,
  openra: byMap,
  openrct2: {},
  openspades: { players: 32 },
  openttd: { players: 255 },
  palworld: { players: 32 },
  "project-zomboid": { players: 254 },
  "quake-ii-original": {},
  "re-volt-rvgl": { players: 16 },
  "red-eclipse": {},
  "renegade-x": { players: 64 },
  "rimworld-together": byServer,
  rust: {},
  satisfactory: {},
  "soldier-of-fortune-platinum-edition": { players: 32 },
  "sonic-robo-blast-2-kart": { players: 16 },
  "space-station-14": byServer,
  "star-wars-jedi-knight-ii": { players: 32 },
  supertuxkart: {},
  "team-fortress-2": { players: 32 },
  teeworlds: { players: 16 },
  terraria: { players: 255 },
  "tf2-classified": {},
  trackmania: byServer,
  triplea: byMap,
  "unfortunate-spacemen": { varies: "mode" },
  "unreal-tournament": { players: 32 },
  unturned: { players: 200 },
  unvanquished: { players: 64 },
  valheim: { players: 10 },
  veloren: configurable,
  "vintage-story": configurable,
  "warzone-2100": { players: 10 },
  "wolfenstein-enemy-territory": { players: 64 },
  xonotic: { managed: 64 },
  ysoccer: { varies: "mode" },
  ...Object.fromEntries(Object.entries(PARTY_ONLY_GAMES).map(([slug, game]) => [slug, { players: game.cap, managed: null }])),
};

const aliases = new Map([
  ["0-ad", "0ad"], ["openmohaa", "medal-of-honor-allied-assault"],
  ["counterstrike2", "counter-strike-2"], ["cs2", "counter-strike-2"], ["csgo", "counter-strike-2"],
]);

export function serverCapacity(recipe: string) {
  const key = aliases.get(recipe) ?? recipe;
  if (!Object.hasOwn(capacities, key)) return null;
  const { players, managed, varies } = capacities[key];
  // Reborn community servers can use 32 and 64. Rental packages still cap at 24.
  const host = managed === null ? null : managed ?? knownRecipePlayerLimit(key) ?? players;
  const communityMax = host == null ? null : Math.min(64, host, players ?? Infinity);
  let label = "Varies by " + (varies ?? "server");
  if (players != null) {
    label = String(players);
    if (communityMax != null && communityMax < players) label += " · " + communityMax + " on PlayBound";
  } else if (communityMax != null) {
    label = communityMax + " on PlayBound";
    if (varies && varies !== "server") label += " · varies by " + varies;
  }
  return { maxPlayersPerServer: players ?? null, communityMax, label };
}

// Only inherit an engine for compatible editions. For example GMDX cannot
// use the HX server, and the stock Enhanced client cannot join Quake II 3.20.
const editionOnly = new Map([
  ["battlefield-1943", "Reborn"], ["quake-ii-enhanced", "Original"],
  ["deus-ex-goty-edition", "HX Co-op"], ["morrowind", "TES3MP"],
  ["rimworld", "RimWorld Together"], ["re-volt-rvgl", "RVGL Online"],
  ["freedoom", "Zandronum"], ["rollercoaster-tycoon", "OpenRCT2"],
  ["alien-swarm", "Reactive Drop"],
]);

const editionEngines = new Map([
  ["rimworld:rimworld-together", "rimworld-together"],
  ["minecraft:bedrock", "minecraft-bedrock"], ["minecraft:java", "minecraft-java"],
]);
// A recipe-only probe tests one concrete runtime. Shared engines (OpenRA,
// Soldier of Fortune, etc.) don't establish evidence for their optional mods.
const startupProfiles = new Map<string, string>([
  ...[...editionRecipes, ...editionEngines].map(([key, recipe]) => [recipe, key] as const),
  ["deus-ex-goty-edition", "deus-ex-goty-edition:playbound-hx-coop"],
  ["re-volt-rvgl", "re-volt-rvgl:rvgl-online"],
  ["morrowind", "morrowind:tes3mp"],
  ["freedoom", "freedoom:zandronum"],
]);

export function startupProfileKey(recipe: string) {
  return startupProfiles.get(recipe) ?? trialSampleKey(recipe);
}

const compatible: Record<string, string[]> = {
  "deus-ex-goty-edition": ["hx-coop", "playbound-hx-coop"],
  "re-volt-rvgl": ["rvgl-online"],
  morrowind: ["tes3mp"],
  freedoom: ["zandronum"],
  "arma-cold-war-assault-remastered": ["csla-ii", "fdfmod"],
  luanti: ["voxelibre", "mineclonia", "nodecore", "exile", "asuna"],
  "medal-of-honor-allied-assault": ["openmohaa"],
  openra: ["combined-arms", "crystallized-nexus", "tiberian-dawn-hd", "ra2", "romanovs-vengeance", "openhv"],
  "soldier-of-fortune-platinum-edition": ["openmerc"],
  "star-wars-jedi-knight-ii": ["jk2mv"],
  "wolfenstein-enemy-territory": ["et-legacy", "truecombat-elite"],
  triplea: ["triplea-portable"],
  ysoccer: ["ysoccer-tournament"],
};

export function editionServerCapacity(game: string, edition: string) {
  if (edition === "official" || edition === "base") return editionOnly.has(game) ? null : serverCapacity(game);
  const profile = game + ":" + edition;
  // These editions have no validated PlayBound room size. Keep the base
  // server's capacity and the mod's server settings independent.
  if (profile === "arma-3:cold-war-rearmed-iii") {
    return { maxPlayersPerServer: null, communityMax: null, label: "Varies by mission" };
  }
  if (profile === "grand-theft-auto-v:fivem" || profile === "grand-theft-auto-v-legacy:fivem") {
    return { maxPlayersPerServer: null, communityMax: null, label: "Varies by server" };
  }
  const engine = editionRecipeSlug(profile) ?? editionEngines.get(profile);
  if (engine) return serverCapacity(engine);
  return Object.hasOwn(compatible, game) && compatible[game].includes(edition) ? serverCapacity(game) : null;
}

export function requiresEditionCapacity(game: string) {
  return editionOnly.has(game);
}

export function gameServerCapacity(game: string, editions: readonly { slug: string }[] = []) {
  const editionName = editionOnly.get(game);
  if (!editionName) return serverCapacity(game);
  for (const edition of editions) {
    const cap = editionServerCapacity(game, edition.slug);
    if (cap) return { ...cap, label: cap.label + " · " + editionName };
  }
  return null;
}
