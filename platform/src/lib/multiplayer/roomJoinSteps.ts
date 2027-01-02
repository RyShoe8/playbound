import type { PartyHostMode } from "./adapters";

// Only instructions for the client the party actually selected. These
// guides do not register modes, reserve rooms or certify a match result.
type Steps = readonly [string, string];
type Room = Exclude<PartyHostMode, "couch">;
type Guide = Partial<Record<Room, Steps>>;

const joinPublic = (first: string, second: string): Guide => ({ public: [first, second] });
const host = (first: string, second: string): Guide => ({ self: [first, second] });
function server(first: string, second: string): Guide {
  return { public: [first, second], dedicated: [first, second] };
}

function arma(mod: string): Guide {
  return joinPublic(
    "Start Cold War Assault Remastered " + mod + ". Check the server’s mission and required mods before joining.",
    "Pick an open role on the same side as your squad. Wait for everyone to finish loading before you ready up.");
}

function freelancer(client: string, setup: string): Guide {
  return host("Use " + client + " on every PC. " + setup,
    "If you’re running a private server, join it from Multiplayer using the host’s party address. Characters belong to that server.");
}

function marathon(scenario: string): Guide {
  return host("Open " + scenario + " in Aleph One. One player selects Gather Network Game and chooses a map.",
    "Everyone else selects Join Network Game and enters the gatherer’s party address. Check the player list before starting.");
}

function trains(build: string): Guide {
  return {
    ...host("Start " + build + " on every PC. In Multiplayer, the host starts a server and chooses a map or saved game.",
      "Join the host’s party address. Match any required NewGRFs, then join a company or start your own."),
    ...server("Use the same version of " + build + " as the server. If any NewGRFs are missing, check the content list before joining.",
      "In the company list, join your friends’ company to share its network or start a new one to compete."),
  };
}

function station(world: string): Guide {
  return {
    ...host("The host needs a running " + world + " server. Open the SS14 launcher and sign in on each computer.",
      "Use Direct Connect with the host’s party address. Pick roles together and join the same shift."),
    ...server("Sign in to the SS14 launcher. Check that the selected server is running " + world + " before joining.",
      "Let the launcher load that server’s content. If the shift has started, choose an open job and tell your crew where you spawned."),
  };
}

function tripleA(client: string): Guide {
  return {
    ...host("Open " + client + ". Use the same engine and map version. The host creates a network game and chooses the scenario.",
      "Join with the host’s party address and port. Claim your powers and check who controls the remaining ones before the first turn."),
    dedicated: ["Use " + client + " with the map and engine version listed for the room.",
      "Join the network game at the party address. Assign every power to a player or AI before starting."],
  };
}

const mohaa = (client: string) => server(
  "Start " + client + " with Allied Assault data. Check that everyone has the current map and the same required mods.",
  "Join the party server. If you land at the menu, enter its address and port in Multiplayer. Choose a side once the map loads.");

const fortress = (client: string) => server(
  "Open " + client + " and join the selected server. If you stop at the menu, use the server browser to find its address.",
  "Let the map finish loading. Select a team and class, then check your friends are on the player list.");

const keepers = host(
  "Run the same KeeperFX build on both computers. In Multiplayer, choose ENet/UDP. One keeper creates the game.",
  "The other keeper joins using the host’s party address. Choose a two-player map and check both keepers are in the lobby.");

const cars: Guide = {
  ...host("Use matching RVGL builds and track packs. One player hosts a multiplayer lobby and chooses a track everyone has.",
    "Join by the host’s party address. Pick cars and wait for the host to start the race."),
  dedicated: [
    "Use the Community Online Edition. Join the lobby and choose your car. Wait for the other racers to appear.",
    "The party leader opens the PlayBound overlay with Ctrl+P, chooses the track and race settings, then starts the race.",
  ],
};

const tees: Guide = {
  ...host("The host starts a Teeworlds server and picks the game type and map.",
    "In the browser, enter the host’s party address and port. Join a team if you start as a spectator."),
  ...server("Choose the party server in the Teeworlds browser. Check the game version, map and game type.",
    "If you start in spectator mode, join the game and pick a side for team modes."),
};

const guides = new Map<string, Guide>([
  ["arma-cold-war-assault-remastered", arma("without conversion mods")],
  ["arma-cold-war-assault-remastered:csla-ii", arma("with ČSLA II enabled")],
  ["arma-cold-war-assault-remastered:fdfmod", arma("with FDFMOD enabled")],
  ["alien-swarm:alien-swarm-reactive-drop", {
    ...host("Launch Reactive Drop. One player hosts a mission and shares the lobby with the party.",
      "Join that lobby from Reactive Drop and choose your marines and equipment at the briefing."),
    ...joinPublic("Use Reactive Drop to join the party server. Wait for any required Workshop maps to finish downloading.",
      "In the briefing, pick a marine and gear. Check the mission’s class requirements before everyone readies up."),
  }],
  ["assaultcube", server("Join the selected AssaultCube server. If you’re still at the menu, find it in Multiplayer by its name or address.",
    "Check the map and mode. Join a team for team games or leave spectator mode to spawn.")],
  ["bombsquad", { dedicated: [
    "In BombSquad, open Gather and choose Manual. Enter the address and port shown in the party.",
    "Connect and join with your controller. Pick a character before the next round starts.",
  ] }],
  ["c-dogs-sdl", host("The leader opens C-Dogs SDL, hosts a network game and chooses a campaign. Leave the game open.",
    "Guests join the host from the party. If asked, enter the party address without a port. Choose a character before starting.")],
  ["counter-strike-2", server("Use CS2 to join the party’s server. If you land at the menu, open the developer console and enter connect followed by the address and port.",
    "Let the map load. Select a side and check who’s still spectating before starting the first round.")],
  ["counter-strike-source", joinPublic("Open Counter-Strike: Source and join the server selected in the party. Check its map and available slots.",
    "If you stay at the menu, find that address in the server browser. Pick a team and player model to spawn.")],
  ["dungeon-keeper-gold", host("For TCP/IP or ENet play, select the KeeperFX edition on both PCs first. Classic DOS multiplayer uses a different network setup.",
    "Start the party with KeeperFX, choose Multiplayer and use the same connection type. One keeper hosts and the other joins.")],
  ["dungeon-keeper-gold:keeperfx", keepers],
  ["earth-2140-trilogy", { dedicated: [
    "Use your licensed Earth 2140 files to set up OpenE2140 through Editions. Everyone needs that client to join this room.",
    "Launch OpenE2140, join the party address and take a player slot. Check teams and starting positions before you ready up.",
  ] }],
  ["earth-2140-trilogy:opene2140", server("Open OpenE2140 with the same mod version as the party server. If you land at the menu, use Multiplayer to join its address.",
    "Take a player slot in the lobby. Set your faction and starting position if the map allows it, then ready up.")],
  ["fistful-of-frags", joinPublic("Find the party’s server by name and map in the Fistful of Frags browser.",
    "Join the same match. In a team game, compare factions before choosing your loadout.")],
  ["flightgear", host("The host needs a running FlightGear multiplayer server. Each pilot sets a different callsign and the host’s party address and port.",
    "Set the same starting airport with separate parking positions. Look for one another in the pilot list before taxiing.")],
  ["freelancer:freelancer-vanilla", freelancer("unmodified Freelancer", "The host starts FLServer and keeps it running.")],
  ["freelancer:freelancer-hd-fluf", freelancer("Freelancer HD with FLUF", "Match the server’s mod requirements before creating a pilot.")],
  ["freelancer:liberty", freelancer("Liberty", "Use a server compatible with the Liberty engine. Check the server build before starting.")],
  ["freelancer:discovery", freelancer("Discovery Freelancer", "For the shared universe, finish updating in Discovery’s launcher and choose the same Discovery server.")],
  ["freelancer:crossfire", freelancer("Crossfire", "Finish the multiplayer update in its launcher. Choose the Crossfire server together.")],
  ["freelancer:shattered-worlds", freelancer("Shattered Worlds: Warpath", "Check the server is running the same Warpath build and fleet rules.")],
  ["goldeneye-source", joinPublic("Open GoldenEye: Source and find the selected server by name and map.",
    "Wait for the level to load. Pick a character and, for a team scenario, choose your side.")],
  ["hedgewars", {
    ...host("In Hedgewars, open network play and start a LAN server. Guests join the host’s party address.",
      "One player creates a room. Join that room, add your teams and ready up after the host sets the scheme and map."),
    ...server("Connect to the party server, then choose the same room. If it’s empty, have one person create a room and share its name.",
      "Add a hedgehog team each. Check the map, weapons and game scheme before marking yourselves ready."),
  }],
  ["hypersomnia", server("Connect to the selected arena. If you’re still at the menu, use the party’s server address and port.",
    "Wait for the arena download to finish. Choose a faction and check that everyone has left spectator mode.")],
  ["marathon-2", marathon("Marathon 2")],
  ["marathon-2:marathon-infinity", marathon("Marathon Infinity")],
  ["medal-of-honor-allied-assault", mohaa("Allied Assault")],
  ["medal-of-honor-allied-assault:openmohaa", mohaa("OpenMoHAA")],
  ["no-more-room-in-hell", joinPublic("Join the selected server from the in-game browser. Match the server name and map.",
    "If the round is underway, check whether you’re spectating. Wait for a respawn or the next round to regroup.")],
  ["openttd", trains("OpenTTD")],
  ["openttd:jgrpp", trains("JGR’s Patchpack")],
  ["re-volt-rvgl", cars],
  ["re-volt-rvgl:rvgl-online", cars],
  ["re-volt-rvgl:rvgl-original", {
    self: cars.self,
    dedicated: ["Switch to the Community Online Edition for the hosted lobby so everyone has the same car and track packs.", cars.dedicated![1]],
  }],
  ["red-eclipse", joinPublic("Open the Red Eclipse server browser and match the party’s server name and map.",
    "Join and let the arena load. Check the game mode and move out of spectator mode to spawn.")],
  ["rimworld:rimworld-together", joinPublic("Enable RimWorld Together and restart RimWorld if you changed the mod list. Match the server’s required mods.",
    "Use RimWorld Together to join the selected address. Sign in on that server to reach your shared world.")],
  ["rollercoaster-tycoon:openrct2", joinPublic("Open Multiplayer in OpenRCT2. Enter your player name and find the park, or add the selected server address.",
    "Use the same OpenRCT2 version. If you can see the park but can’t build, ask the host for building permissions.")],
  ["star-wars-dark-forces-remaster:co-op-edition", host("Use Dark Forces Co-op Edition on every PC. The Windows host needs the original game data. Leave the campaign server running while the host plays.",
    "Check the mission and difficulty before you ready up. The mission can begin as soon as two players are ready.")],
  ["space-station-14", station("Space Station 14")],
  ["space-station-14:frontier-station", station("Frontier Station")],
  ["starcraft", {
    ...joinPublic("Open the same StarCraft version and region. Use the game name shared by your party to find the match.",
      "Check the scenario and teams before the host starts. A Brood War room requires Brood War on each PC."),
    ...host("Choose the same StarCraft or Brood War client and LAN connection type on every PC. One player creates a game.",
      "Join the host’s game by name and wait for the map transfer. Check your team and race before starting."),
  }],
  ["team-fortress-2", fortress("Team Fortress 2")],
  ["team-fortress-2:open-fortress", fortress("Open Fortress")],
  ["teeworlds", tees],
  ["teeworlds:ddnet", {
    ...host("The host starts the DDNet server with the race map. Everyone else connects using the host’s party address.",
      "Choose the same numbered team before crossing the start line if you want to finish together."),
    ...joinPublic("Use DDNet to join the race server selected in the party. Wait for the map to finish downloading.",
      "Get into the same numbered team before anyone crosses the start line."),
  }],
  ["morrowind:tes3mp", {
    ...host("The host starts a TES3MP server. Everyone needs the server’s plugin list in the same load order.",
      "Connect with TES3MP using the host’s party address. Sign in with your character on that world."),
    ...server("Open TES3MP with the server’s plugins in the right order. If the browser opens, match the party’s address and port.",
      "Register or sign in on that server. Characters stay with their world, so return to the same server next time."),
  }],
  ["triplea", tripleA("TripleA")],
  ["triplea:triplea-portable", tripleA("TripleA Portable")],
  ["unturned", joinPublic("Choose Connect in Unturned and enter the party server’s address and port if asked.",
    "Let Workshop content finish downloading. Check the map and group up at the same landmark once you spawn.")],
]);

export function roomJoinSteps(game: string, edition: string | null | undefined, mode: Room): string[] {
  const key = !edition || edition === "base" || edition === "official" ? game : game + ":" + edition;
  const steps = guides.get(key)?.[mode];
  return steps ? [...steps] : [];
}
