/*
 * "agent-local": the VPS agent asks the server on its own port (Steam A2S,
 * Quake 3 getstatus, Mindustry ping, AssaultCube info, SS14 /status, TES3MP
 * online file, OpenTTD game info, BZFlag, Teeworlds 0.7, Veloren metrics,
 * SuperTuxKart discovery, fgms, Zandronum, BombSquad, TCP client counts).
 * See platform/game-host/playerQueries.js. RVGL and 0 A.D. have no usable
 * query, so they are never rotated automatically.
 */
export const QUERY_BY_GAME: Record<string, string> = {
  "arma-3": "agent-local",
  "arma-cold-war-assault-remastered": "agent-local",
  "aneurism-iv": "agent-local",
  unturned: "agent-local",
  "core-keeper": "agent-local",
  rimworld: "agent-local",
  "rimworld-together": "agent-local",
  "counter-strike-2": "agent-local",
  "unreal-tournament": "agent-local",
  openspades: "agent-local",
  "tf2-classified": "agent-local",
  "alien-swarm-reactive-drop": "agent-local",
  "openrct2": "agent-local",
  ddnet: "agent-local",
  "fistful-of-frags": "agent-local",
  "no-more-room-in-hell": "agent-local",
  "counter-strike-source": "agent-local",
  "goldeneye-source": "agent-local",
  "open-fortress": "agent-local",
  "deus-ex-goty-edition": "agent-local",
  "soldier-of-fortune-platinum-edition": "agent-local",
  "team-fortress-2": "agent-local",
  xonotic: "agent-local",
  "battlefield-1943-reborn": "agent-local",
  "red-eclipse": "agent-local",
  openarena: "agent-local",
  "star-wars-jedi-knight-ii": "agent-local",
  "wolfenstein-enemy-territory": "agent-local",
  unvanquished: "agent-local",
  "medal-of-honor-allied-assault": "agent-local",
  mindustry: "agent-local",
  assaultcube: "agent-local",
  "space-station-14": "agent-local",
  morrowind: "agent-local",
  openttd: "agent-local",
  bzflag: "agent-local",
  teeworlds: "agent-local",
  veloren: "agent-local",
  supertuxkart: "agent-local",
  flightgear: "agent-local",
  freedoom: "agent-local",
  bombsquad: "agent-local",
  // TCP games without a query protocol: the agent counts established
  // connections on the room's port (only while it is listening).
  freeciv: "agent-local",
  terraria: "agent-local",
  "battle-for-wesnoth": "agent-local",
  triplea: "agent-local",
  hedgewars: "agent-local",
  "warzone-2100": "agent-local",
  ysoccer: "agent-local",
  // OpenRA-family community servers advertise on the OpenRA master list.
  openra: "openra-master",
  openhv: "openra-master",
  "hurry-curry": "hurry-curry-registry",
  "earth-2140-trilogy": "openra-master",
  "luanti": "luanti-master",
  "hypersomnia": "hypersomnia-master",
};

/** Only titles with a real occupancy query can contribute a hosted-only counter. */
export function hasHostedOccupancy(slug: string): boolean {
  return Object.hasOwn(QUERY_BY_GAME, slug);
}
