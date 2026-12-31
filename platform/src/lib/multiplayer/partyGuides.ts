// The leader and guests see these same steps on the website and in the launcher.
// A game's own browser or lobby is not a PlayBound server reservation.
export const nativePartyGuides: Record<string, [string, string, ...string[]]> = {
  "command-conquer-generals-zero-hour": ["Generals Zero Hour",
    "Start Zero Hour with matching patches and mods. For a LAN match, connect to the same network and select Multiplayer, then Network.",
    "One commander hosts a match. Join that room and compare the map and teams. Zero Hour Unbound has a separate lobby."],
  "crimson-skies": ["Crimson Skies",
    "Use the original PC release on every machine and agree on one network. In Multiplayer, one pilot hosts a game.",
    "Share the host’s address and join with the same patch. A CSVM join code works only in CSVM."],
  "empire-total-war": ["Empire Total War",
    "Use matching platforms, game versions and mods. In Multiplayer, choose an online battle or a LAN battle together.",
    "The host creates a battle and shares its name. Join it in the battle list, choose factions and ready up."],
  malignus: ["Malignus",
    "Compare game versions before starting co-op. Everyone needs the same early access build.",
    "Choose one player to host. Have the others join that player through the game’s co-op menu before starting the session."],
  "road-rash-30th-anniversary-edition": ["Road Rash",
    "Connect to the same local network. Open Mano a Mano and have one racer choose Host and TCP/IP.",
    "The other riders choose Join on that network. Wait until everyone appears before choosing the race."],
  "dr-robotniks-ring-racers": ["Dr. Robotnik’s Ring Racers",
    "Match your Ring Racers version and add-ons. Pick a server with enough open places in the online server list.",
    "Share the server name and race mode. Check everyone made it onto the grid before the next race."],
  "freespace-2": ["FreeSpace 2",
    "For retail multiplayer, choose the same engine, create multiplayer pilots and use the same mission files.",
    "One pilot hosts. Add the host’s reachable address in the multiplayer options and join while the game is forming. For story missions, select a co-op edition together."],
  hytale: ["Hytale",
    "The host opens their world, then opens Online Play and lets friends join.",
    "Send the share code directly to people you trust. Guests join with that code. The world closes when the host leaves."],
  "knockout-city": ["Knockout City",
    "Use the Private Server Edition. Choose a running community server and share its entry with the crew.",
    "Connect to that same server through your launcher and group up there. Progress can differ between servers."],
  "mount-and-blade-ii-bannerlord": ["Mount & Blade II Bannerlord",
    "Launch Bannerlord multiplayer on the same version. Check the required modules before choosing a custom server.",
    "Share the server name and mode. Join through the custom server list and check team balance before deploying."],
  "neverwinter-nights-enhanced-edition": ["Neverwinter Nights Enhanced Edition",
    "Pick a module and a host. Everyone needs the same game version, expansions and any required custom content.",
    "In Multiplayer, find the host’s game or use Direct Connect. Let any NWSync downloads finish, then select a character on that server."],
  "operation-harsh-doorstop": ["Operation Harsh Doorstop",
    "Pick a server that has room for the whole squad. Compare the map, mode and required mods before connecting.",
    "Share its exact name in party chat. Join it in the server browser and choose the same faction and squad where team balance allows."],
  puck: ["Puck",
    "Choose a hockey server in the same region with enough open skater and goalie positions.",
    "Share the server name. Join the same rink and check sides and positions before the face-off."],
  "scp-secret-laboratory": ["SCP Secret Laboratory",
    "Pick a server with enough open places for everyone. Share its name and check its language and rules.",
    "Find it in the server browser. If you enter as a spectator, stay for the next round. Roles are assigned by the server."],
  "star-wars-battlefront-ii-classic-2005": ["Battlefront II (Classic, 2005)",
    "Start the 2005 PC version with matching map packs and patches. Steam and GOG players can use the same multiplayer list.",
    "One player picks a server and shares its name and era. Join that server in Multiplayer, then choose a side."],
  staxel: ["Staxel",
    "Choose who keeps the farm. That player starts the server and joins first to set up the world.",
    "Share the reachable server address privately. Everyone joins the same farm in Multiplayer with matching mods."],
  "urban-terror": ["Urban Terror",
    "Match the server’s game version. Share its full name, game type and map with the party.",
    "Join through the server browser. If you have an address instead, enter /connect followed by the address and port in the console."],
  wreckfest: ["Wreckfest",
    "Match the host’s platform, game build and enabled mods in the same order. Restart after changing mods.",
    "Find the same server in Multiplayer. Check the allowed vehicle class and special vehicle rules before selecting a car."],
  "zombie-panic-source": ["Zombie Panic! Source",
    "Open the Steam mod, then pick a server running the game mode and map you want. Share the name with everyone.",
    "Join from the server list. In the lobby, take the entrance for your preferred side if the round allows it."],
  "mount-and-blade-warband": ["Mount & Blade Warband",
    "Select Native in the Warband launcher. Everyone needs the same module and patch.",
    "Choose Multiplayer and join the same Native server. Share the name and mode before choosing factions."],
  sbox: ["s&box",
    "Share the exact game in s&box first. Different games can use the same map.",
    "Have one player start a multiplayer session. Join that player’s lobby or server from the same game and compare the roster."],
};

// Directions specific to a release that shares the parent's transport.
// Keep them out of the guide for the vanilla client.
// These local games also have an online option. Keep the shared-screen
// adapter intact and show these directions only for the native mode.
export const nativeVersusGuides = new Map<string, string[]>([
  ["the-king-of-fighters-97-global-match", [
    "Both players need Global Match on the same online service. Sign in before opening the game’s online mode.",
    "Invite your opponent to a player match. For local versus on one copy, choose PlayBound’s shared-screen mode instead.",
  ]],
  ["the-last-blade-2", [
    "For the GOG release, both players sign in to GOG Galaxy and start the game online.",
    "Meet in a player match and check the opponent’s name. To play local versus on one copy, choose shared-screen play.",
  ]],
]);

export const shardNames = new Map([
  ["dark-age-of-camelot:eden", "Eden"],
  ["dark-age-of-camelot:blackthorn", "Blackthorn"],
  ["asherons-call:coldeve", "Coldeve"],
  ["asherons-call:levistras", "Levistras"],
  ["asherons-call:seedsow", "Seedsow"],
  ["asherons-call:dekarutide", "Dekarutide"],
]);

export const editionPartyGuides = new Map<string, string[]>([
  ["crimson-skies:csvm", [
    "Use the same CSVM release and original PC data. The host opens the multiplayer lobby and picks a game or a co-op campaign.",
    "Share the join code privately. Choose Join by Code in CSVM. Up to four pilots can fly the campaign together.",
  ]],
  ["descent:dxx-rebirth", [
    "Run the same DXX-Rebirth version and mission set. One pilot hosts a netgame and lists it on the tracker.",
    "Share the name and join that game from the tracker. Check the level and game type before launching.",
  ]],
  ["diablo-hellfire:devilutionx", [
    "Everyone opens DevilutionX in the same mode, Diablo or Hellfire, on matching versions.",
    "In Multiplayer, choose the same connection method. Have one player create the game and share the join details privately.",
  ]],
  ["dota-2:dota-2-workshop", [
    "Open Arcade in Dota 2. Share the exact custom game and let everyone finish downloading its current version.",
    "Start a private lobby for that game, invite the party and check the team slots before starting.",
  ]],
  ["arma-3:cold-war-rearmed-iii", [
    "In the Arma 3 launcher, load the same Cold War Rearmed III preset, dependencies and mission pack.",
    "Share the server name or address and verify the required mods in the launcher before joining. Choose slots in the mission lobby.",
  ]],
  ["star-wars-jedi-knight-jedi-academy:movie-battles-ii", [
    "Update Movie Battles II through its launcher and start the mod. Use the Movie Battles II server list.",
    "Share the server name and mode. Join the same server and choose a class for the next round.",
  ]],
  ["mass-effect-legendary-edition:me-coop", [
    "Use the same ME-Coop release. Launch Mass Effect 1 and check for CO-OP MOD on the menu. The player keeping Shepard’s save hosts.",
    "For online play, send each guest their connection code privately. Guests send the reply code back to the host. Up to three players can join the story.",
  ]],
  ["kenshi:kenshicoop", [
    "Both players need matching Steam builds with RE_Kenshi and KenshiCoop enabled. Press F2 to open the co-op panel.",
    "Exchange Steam IDs privately in the panel. One player loads the shared save and hosts. The second joins from the main menu and controls their own squad.",
  ]],
  ["scp-containment-breach:multiplayer", [
    "Launch SCP Containment Breach Multiplayer in Steam. Choose co-op escape or Breach with your group.",
    "Have everyone open Multiplayer before accepting the host’s Steam invite. If an invite expired, stay on that screen and request another.",
  ]],
  ["scp-containment-breach:labrat", [
    "Launch SCP Labrat on every machine. VR and desktop players can join the same session.",
    "One player creates a private lobby and sends the invite code directly to the others. Enter it in Labrat’s multiplayer menu.",
  ]],
]);
