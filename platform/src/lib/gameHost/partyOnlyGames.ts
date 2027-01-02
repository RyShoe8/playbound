/**
 * Free games PlayBound added for parties. Rentals and community rotation stay
 * closed while a game has a `dedicatedServerPending` note, and always for the
 * games in dedicatedHosting/rentalsBarred.ts.
 *
 * Ports and caps must match PARTY_GAMES in game-host/partyGames.js; a test
 * checks them. `menu` is for clients that cannot open an address themselves:
 * everyone else gets the address on the command line from Join Game.
 */
type PartyOnlyGame = { title: string; port: number; portEnd: number; cap: number; menu?: string; protocol?: "both" };

const source = "If the game stops at its menu, open the console and enter: connect <party address>:<port>";

export const PARTY_ONLY_GAMES: Readonly<Record<string, PartyOnlyGame>> = {
  "sven-co-op": { title: "Sven Co-op", port: 29100, portEnd: 29109, cap: 32, menu: source },
  dystopia: { title: "Dystopia", port: 29110, portEnd: 29119, cap: 32, menu: source },
  "zombie-panic-source": { title: "Zombie Panic! Source", port: 29120, portEnd: 29129, cap: 24, menu: source },
  "pirates-vikings-and-knights-ii": { title: "Pirates, Vikings & Knights II", port: 29130, portEnd: 29139, cap: 24, menu: source },
  "pre-fortress-2": { title: "Pre-Fortress 2", port: 29140, portEnd: 29149, cap: 24, menu: source },
  cs2d: { title: "CS2D", port: 29150, portEnd: 29159, cap: 32, menu: "Open Find Servers, choose Connect to IP and enter the party address and port." },
  "nazi-zombies-portable": { title: "Nazi Zombies: Portable", port: 29160, portEnd: 29169, cap: 4, menu: source },
  soldat: { title: "Soldat", port: 29180, portEnd: 29189, cap: 32, menu: "Open Join Game, enter the party address and port, then click Join Game." },
  "unreal-tournament-2004": { title: "Unreal Tournament 2004", port: 29200, portEnd: 29239, cap: 32 },
  "urban-terror": { title: "Urban Terror", port: 29240, portEnd: 29249, cap: 32 },
  "cube-2-sauerbraten": { title: "Cube 2: Sauerbraten", port: 29250, portEnd: 29269, cap: 32 },
  srb2: { title: "Sonic Robo Blast 2", port: 29270, portEnd: 29279, cap: 32 },
  "dr-robotniks-ring-racers": { title: "Dr. Robotnik's Ring Racers", port: 29280, portEnd: 29289, cap: 15 },
  puck: { title: "Puck", port: 29170, portEnd: 29179, cap: 12, protocol: "both", menu: "If the game stops at its menu, open Direct Connect and enter the party address and port." },
  "operation-harsh-doorstop": { title: "Operation: Harsh Doorstop", port: 29290, portEnd: 29319, cap: 16, menu: "If the game stops at its menu, open the console and enter: open <party address>:<port>" },
  "mount-and-blade-warband": { title: "Mount & Blade: Warband", port: 29320, portEnd: 29339, cap: 32, protocol: "both", menu: "Choose Native, open Multiplayer, then Join a Game and enter the party address and port." },
};

export const isPartyOnlyGame = (slug: string) => Object.hasOwn(PARTY_ONLY_GAMES, slug);
