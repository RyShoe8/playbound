import { openRaModFor } from "../multiplayer/openRaMod";

// One policy for the API, party service, library buttons, game pages and marketing.
// Each route has a launcher join template and a real population source. An
// untagged directory row is only valid for the listed protocol, never all
// editions of a game. Hosted-only routes ignore external lobby/total rows.
type Route = { title: string; directory: string[]; hosted: string[] };
const games = new Map<string, Route>();
function register(slug: string, title: string, directory = ["official"], hosted: string[] = []) {
  games.set(slug, { title, directory, hosted });
}

register("0ad", "0 A.D.");
register("arma-cold-war-assault-remastered", "ARMA: Cold War Assault Remastered", ["official", "csla-ii", "fdfmod"]);
register("counter-strike-2", "Counter-Strike 2");
register("counter-strike-source", "Counter-Strike: Source");
register("fistful-of-frags", "Fistful of Frags");
register("freeciv", "Freeciv");
register("hypersomnia", "Hypersomnia");
register("luanti", "Luanti", ["official", "voxelibre", "mineclonia", "nodecore", "exile", "asuna"]);
register("medal-of-honor-allied-assault", "Medal of Honor: Allied Assault", ["official", "openmohaa"]);
register("mindustry", "Mindustry");
register("morrowind", "Morrowind", ["tes3mp"]);
register("no-more-room-in-hell", "No More Room in Hell");
register("openarena", "OpenArena");
register("openra", "OpenRA", ["official", "combined-arms", "tiberian-dawn-hd", "crystallized-nexus", "ra2", "openhv"]);
register("openhv", "OpenHV");
register("earth-2140-trilogy", "Earth 2140 Trilogy", ["opene2140"]);
register("renegade-x", "Renegade X");
register("srb2", "Sonic Robo Blast 2");
register("space-station-14", "Space Station 14");
register("supertuxkart", "SuperTuxKart");
register("team-fortress-2", "Team Fortress 2", ["official"], ["tf2-classified", "open-fortress"]);
register("teeworlds", "Teeworlds", ["official", "ddnet"]);
register("unvanquished", "Unvanquished");
register("unturned", "Unturned");
register("veloren", "Veloren");
register("xonotic", "Xonotic");

// The external lists for these games are either absent, static, lobby-only
// or use a coordinator code instead of a game address.
register("alien-swarm", "Alien Swarm", [], ["alien-swarm-reactive-drop"]);
register("assaultcube", "AssaultCube", [], ["official"]);
register("battle-for-wesnoth", "The Battle for Wesnoth", [], ["official"]);
register("bzflag", "BZFlag", [], ["official"]);
register("flightgear", "FlightGear", [], ["official"]);
register("freedoom", "Freedoom", [], ["zandronum"]);
register("goldeneye-source", "GoldenEye: Source", [], ["official"]);
register("hedgewars", "Hedgewars", [], ["official"]);
register("hurry-curry", "Hurry Curry!", ["official"]);
register("openttd", "OpenTTD", [], ["official", "jgrpp"]);
register("red-eclipse", "Red Eclipse", [], ["official"]);
register("rollercoaster-tycoon", "RollerCoaster Tycoon", [], ["openrct2"]);
register("star-wars-jedi-knight-ii", "Jedi Knight II", [], ["official", "jk2mv"]);
register("wolfenstein-enemy-territory", "Wolfenstein: Enemy Territory", [], ["official", "et-legacy"]);
register("ysoccer", "YSoccer", [], ["official", "ysoccer-portable", "ysoccer-tournament"]);

// Old installs still use these engine keys. Do not count them as extra games.
const aliases = new Map([["tes3mp", "morrowind"], ["openmohaa", "medal-of-honor-allied-assault"],
  ["ddnet", "teeworlds"], ["tf2-classified", "team-fortress-2"],
  ["openrct2", "rollercoaster-tycoon"], ["alien-swarm-reactive-drop", "alien-swarm"]]);

export function pulseEdition(slug: string, edition?: string | null) {
  if (edition && edition !== "base" && edition !== "__base__") return edition;
  if (aliases.has(slug)) return slug;
  if (slug === "wolfenstein-enemy-territory") return "et-legacy";
  if (slug === "freedoom") return "zandronum";
  return "official";
}

export function pulseEditionsFor(slug: string) {
  if (aliases.has(slug)) return [slug];
  const route = games.get(slug);
  return route ? [...route.directory, ...route.hosted] : [];
}

export function supportsPulseSelection(slug: string, edition?: string | null): boolean {
  return pulseEditionsFor(slug).includes(pulseEdition(slug, edition));
}

export function pulseDirectory(slug: string, edition?: string | null): string | null {
  const parent = aliases.get(slug) || slug;
  if (!games.get(parent)?.directory.includes(pulseEdition(slug, edition))) return null;
  return parent === "openhv" || parent === "earth-2140-trilogy" ? "openra" : parent;
}

export function pulseMod(slug: string, edition?: string | null) {
  if (slug === "openhv") return "hv";
  if (slug === "earth-2140-trilogy") return "e2140";
  return slug === "openra" ? openRaModFor(edition) : null;
}

export function pulseGames() {
  return Array.from(games, ([slug, route]) => ({ slug, ...route }))
    .sort((a, b) => a.title.localeCompare(b.title, "en"));
}
