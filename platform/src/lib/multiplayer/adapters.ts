/**
 * PlayBound Multiplayer Adapter Framework.
 *
 * Rather than forcing every game onto a single networking stack, PlayBound
 * uses declarative adapters tailored to each game's architecture:
 *
 *   1. `playbound-native` — Custom P2P mod / transport with room codes (e.g. HoloCure).
 *   2. `managed-server`  — Automatic dedicated server process spawned on the PlayBound VPS (e.g. OpenRA, OpenTTD).
 *   3. `direct-ip`       — Direct peer connection with CLI argument join (e.g. KeeperFX, Marathon 2).
 *   4. `virtual-lan`     — LAN-only game put on one L2 overlay so its own discovery works (e.g. HoloCure).
 *   5. `official`        — Unmodified proprietary/official network layer; PlayBound provides party launch & presence only.
 */

import { catalogIntegrationEntries, catalogIntegrations } from "@/lib/integrations/overlay";
import { editionPartyClients } from "./partyClients";
import { roomJoinSteps } from "./roomJoinSteps";
import { PARTY_ONLY_GAMES, isPartyOnlyGame } from "@/lib/gameHost/partyOnlyGames";
import { editionPartyGuides, nativePartyGuides, nativeVersusGuides, shardNames } from "./partyGuides";

export type MultiplayerAdapterType =
  | "playbound-native"
  | "managed-server"
  | "direct-ip"
  | "virtual-lan"
  | "official";

export type MultiplayerTier =
  | "tier1_improved"          // PlayBound Multiplayer Editions (Material UX enhancement)
  | "tier2_automated_server"  // Automated server infrastructure & discovery
  | "tier3_official";         // Party orchestration only (leave networking alone)

export interface HostLaunchConfig {
  launch?: boolean;
  port?: number;
  protocol?: "udp" | "tcp" | "both";
  binaryHint?: string;
  argsTemplate?: string[];
  configFile?: string;
  configKeys?: string[];
  /** Fixed values written to configFile before every start, e.g. a bind address. */
  configValues?: Record<string, string>;
  /** The leader's own game joins this local server as soon as it is listening. */
  leaderJoins?: boolean;
  scriptConfigFile?: string;
  scriptConfigKeys?: string[];
}

export interface ClientLaunchConfig {
  launchArguments?: string[];
  inGameJoinPrompt?: boolean;
  requiresRoomCode?: boolean;
  /** What the player still does in-game once Connect has joined them to the server. */
  inGameSteps?: string[];
}

/**
 * A `virtual-lan` game does its own peer discovery and offers no address to
 * connect to, so PlayBound cannot hand it a host:port. Instead the party is
 * placed on one L2 overlay network and the game's existing LAN discovery does
 * the rest.
 *
 * `adapterFile` is a path inside the install that stores the network adapter
 * the game should listen on. Writing it means the player picks "use the saved
 * adapter" instead of hunting for the overlay in a dropdown.
 */
export interface VirtualLanConfig {
  baseOnly?: boolean;
  /** Discovery needs L2 broadcast, so a routed overlay (WireGuard) will not do. */
  requiresBroadcast?: boolean;
  adapterFile?: string;
  /** Port used by the player's in-game host, which may differ from the VPS recipe. */
  hostPort?: number;
  /** What the player still has to click once the overlay is up. */
  inGameSteps?: string[];
}

/**
 * Hosting the game on the player's own machine instead of the PlayBound VPS.
 *
 * This is an alternative to Connect's default, never a replacement for it.
 * Connect exists precisely because most home connections cannot accept inbound
 * traffic — see /connect — and that has not stopped being true: probing a real
 * home network during this work found neither UPnP nor NAT-PMP available, so
 * automatic port mapping simply fails for a meaningful share of players. A
 * self-hosted room is the right choice when the host has a reachable
 * connection and wants lower latency or control over uptime; the VPS stays the
 * safe default for everyone else.
 *
 * `port` and `protocol` are the same values the VPS uses for this game in
 * HOSTABLE_GAMES — the game listens on its own port regardless of which
 * machine runs it — so a mapping request is derived from data we already
 * trust rather than guessed per game.
 */
export interface SelfHostConfig {
  /** Inbound port to map. Matches the game's own listen port. */
  port: number;
  protocol: "udp" | "tcp" | "both";
  /**
   * Whether a real host-and-join has been performed for this game.
   *
   * The launcher offers self-hosting only where this is true. It is not a
   * detail we can infer: a game's client and its dedicated server are often
   * different binaries, and "the client has a Host button" has to be seen to
   * be believed. Flipping one of these to true is a deliberate act after
   * someone actually hosted a game and had another player join it.
   */
  verified: boolean;
  /** What the player does in-game to start hosting. */
  inGameSteps?: string[];
}

export interface GameMultiplayerAdapter {
  gameSlug: string;
  title: string;
  tier: MultiplayerTier;
  adapterType: MultiplayerAdapterType;
  protocol?: "enet" | "gns" | "udp" | "tcp" | "quake" | "doom" | "custom" | "official";
  host?: HostLaunchConfig;
  client?: ClientLaunchConfig;
  virtualLan?: VirtualLanConfig;
  /** Present when the game can also be hosted on the player's own machine. */
  selfHost?: SelfHostConfig;
  notes?: string;
}

/** Native services still need join guidance, without pretending a server was provisioned. */
// Keep the label and the native join instructions together. These never provision a room.
const nativeLobbies: Record<string, [string, ...string[]]> = {
  ...nativePartyGuides,
  "clone-hero": ["Clone Hero",
    "Update Clone Hero and scan the same chart files on each PC. The first person to join an empty server becomes the host.",
    "In Online, join the same server. Choose a song everyone has, then agree on speed and game mode before picking instruments."],
  "easy-red-2": ["Easy Red 2",
    "The host chooses a mission in Multiplayer, creates a lobby and shares its exact name with the party.",
    "Search for the full lobby name, especially for a private game. Check that everyone has the mission and its required content."],
  "return-of-reckoning": ["Return of Reckoning",
    "Choose characters on the same realm. Share character names and agree on a meeting point in a zone everyone can reach.",
    "The leader types /invite followed by each character’s name. Accept in-game and check the party list before leaving the meeting point."],
  "the-riftbreaker": ["The Riftbreaker",
    "Update to the same build. Have one player host a co-op game and share the lobby details privately.",
    "Join from Multiplayer or use the host’s invite. Wait until everyone is in the lobby before loading the base."],
  "path-of-titans": ["Path of Titans",
    "Add your friends using their Alderon IDs. Have one player join a server that has room for the group.",
    "Join that friend from the Friends list. Pick compatible dinosaurs and send group invitations once everyone is in the world."],
  // https://farworlds.com/support
  "far-worlds": ["Far Worlds",
    "Have one player open Far Worlds and share the party invite link in party chat. Everyone should use that same link.",
    "Check the party list at camp before leaving. A party fits eight players. An open expedition only fits four."],
  // https://diaspora.hard-light.net/faq.html
  "diaspora-shattered-armistice": ["Diaspora: Shattered Armistice",
    "Start the same version of Diaspora and choose multiplayer. For a shared mission, pick co-op instead of the single-player story.",
    "Have one pilot host and share the game name. Join while the group is forming and confirm everyone has the same mission before the briefing."],
  // https://zap-hosting.com/en/help/articles/cubic-odyssey-connect-to-server
  "cubic-odyssey": ["Cubic Odyssey",
    "For a private game, have one player load a galaxy in Private Online and invite the crew. Accept the invitation in the game or through your store client.",
    "If you already have a dedicated server, choose Join Game, then Dedicated Servers. For a private server, choose Join Private and enter the current lobby key including DS-."],
  "dystopia": ["Dystopia",
    "Use the same Dystopia release. Open Browse Servers and share the name and map of a server with room for everyone.",
    "Join that server from the game. Check the player list and agree on Punks or Corps if the server lets you choose."],
  "pirates-vikings-and-knights-ii": ["Pirates, Vikings, and Knights II",
    "Open the in-game server list. Share the chosen server name and map before anyone joins.",
    "If it is missing, compare game versions and refresh the list. Once inside, check which of the three teams has room."],
  "pre-fortress-2": ["Pre-Fortress 2",
    "Everyone should start the same Pre-Fortress 2 build. The regular Team Fortress 2 server list is separate.",
    "Open the server list. Share the name of a server with enough free slots and join that entry together."],
  "zombie-panic": ["Zombie Panic!",
    "Launch the original Zombie Panic! together. Zombie Panic! Source uses different servers.",
    "Pick a server with room for everyone. Share the name and map, then check the player list before the next round."],
  // https://wiki.resonite.com/Session
  "resonite": ["Resonite","One person opens a world and hosts a session. Set access to Private if you only want invited players.","The host sends each player a session invite. Accept it to enter that exact session. Opening the same world separately can create a second copy."],
  "dune-2000": ["Dune 2000", "Open CnCNet from the Dune 2000 folder and choose Dune 2000. Use the same map and game version.", "Leader: create a game in the CnCNet lobby. Share the room name and password in party chat. Friends: join that room and ready up."],
  "offroad-recomp": ["Offroad Recomp", "Use the same revision and mods. In Options > Online Play, choose Host a Game and share Your Code privately.", "Choose Code or Address, enter the code and select Join. The arcade version seats three, NES four and SNES two."],
  "bfme-arena": ["BFME Arena","Sign in to Arena and select the same game and patch. Have one player host a private match from the multiplayer lobby.","Share the room name in your party and join it in Arena. Confirm the map and team slots together."],
  "arcane-merchant": ["Arcane Merchant","Decide whose shop to use. The owner can open an existing shop or start a new one in online co-op.","The owner invites up to three friends. Accept the invitation and check that everyone can see the same shop before opening for the day."],
  "cube-2-sauerbraten": ["Cube 2: Sauerbraten","Choose the same release. In the server browser find a server with room for your party.","Share its name and map. Join that entry together and confirm teams before the match."],
  "gartic-phone-the-telephone-game": ["Gartic Phone","Have one player create a room and copy its invite link. Keep it in the private party.","Open the link in a browser. Wait for everyone’s nickname to appear before starting the first round."],
  "glest-and-glest-advanced-engine": ["Glest","Use matching versions of classic Glest with the same map and tech tree. The host opens network slots in Custom Game.","Guests join with the reachable host address. Check factions and teams before starting. Glest Advanced Engine is a separate build."],
  "megaglest": ["MegaGlest","Match the game version, map and tech tree. Create an Internet game and open a network slot for each guest.","Share the game name and choose it from the lobby. Wait for the map and data checks before starting."],
  "monday-night-combat": ["Monday Night Combat","Use matching PC versions and look for a reachable community server with enough open seats.","Share the server name and mode. Join the same entry in the server browser and confirm the roster."],
  "no-plates": ["NO PLATES","Host an online race or championship and send the lobby code to your party.","Enter the code and check the damage, upgrade and weapon settings together before the start."],
  "parking-garage-rally-circuit": ["Parking Garage Rally Circuit","Choose real-time multiplayer and create a lobby. Share the lobby details with up to seven other drivers.","Join the same lobby and check the driver list. Use split screen on the host for local contact racing."],
  "top-eleven-be-a-football-manager": ["Top Eleven","Add the other manager as a friend in Top Eleven. Agree on a kickoff time.","Arrange a friendly against that manager. Check the fixture in both schedules and open the match when it starts."],
  "tribes-2": ["Tribes 2","Use matching TribesNEXT clients. Sign in and find a server with enough open places.","Share its name, mod and map. Join the same server from the browser and confirm teams."],
  "volleyball-legends": ["Volleyball Legends","Sign in to Roblox and agree on a server with room for the group. Check that joining friends is allowed.","Join the same instance through Roblox and meet in the lobby before queuing. A shared lobby does not guarantee team assignments."],
  firestorm: ["Firestorm","In Totem Arts Game Centre choose Firestorm and press Play.","Open Multiplayer. Share a server name with enough free places in party chat and join it together.","On the same team, hold Tab and click the middle mouse button to select the same squad. Choose a spawn and press Space."],
  // https://www.beyondallreason.info/faq/can-i-host-a-server-by-myself
  "beyond-all-reason": ["Beyond All Reason","Open Multiplayer and join an empty battle. Share its name with your party.",
    "Everyone joins that battle before the host enters !lock in battle chat. Wait for the map download and ready up."],
  // https://zero-k.info/mediawiki/Game_Lobby
  "zero-k": ["Zero-K","Choose Multiplayer, Custom Game, then Host Game. Set a password and share the room name and password privately.",
    "Friends open Custom Game and join that room. Check teams and wait for all map and game downloads before starting."],
  "7-days-to-die": ["7 Days to Die","Launch the same game version and install the server's required mods.","Open Join a Game. Use Connect to IP with the host and port shared in your party."],
  "among-us": ["Among Us","Choose the same server region. The host picks Classic or Hide n Seek and creates a private room.","Send the room code privately. Enter it in that region and confirm the player list before the host starts."],
  "ark-survival-ascended": ["ARK: Survival Ascended","Launch ARK: Survival Ascended on the same build as the host.","Open Join Game, choose Unofficial and search for the session name. Allow time for the server's required mods to download."],
  "ark-survival-evolved": ["ARK: Survival Evolved","Launch ARK: Survival Evolved and select the map used by the server.","In Join ARK, find the host's session under Unofficial. Share its exact session name with the party."],
  "arma-3": ["Arma 3","Share the server address and port. Use the stock game for an unmodded mission.","In the Arma 3 Launcher, choose Servers, then Direct Connect. Enter the address and port. Review the required mods before joining."],
  "dark-age-of-camelot": ["Dark Age of Camelot","Pick the same edition first: the official game, Eden and Blackthorn are separate worlds. Then choose the same realm before making characters.","Share character names in party chat, meet in the same starting area and invite each other to a group."],
  "dayz": ["DayZ","Match the DayZ branch first. Share the server name, map and region, and check whether it is Official or Community.","In the DayZ launcher, open Servers and find that entry in the matching tab. Choose Join, let the launcher set up required mods and wait for everyone to load the map."],
  "descent": ["Descent","For the original game, match your DOS network setup and mission files. Select Multiplayer on each copy.","One pilot starts a network game. The others join that game before the host starts the level. The DXX-Rebirth tracker needs the DXX-Rebirth edition."],
  "diablo-hellfire": ["Diablo + Hellfire","For multiplayer, launch the original Diablo game on matching versions.","Agree on a connection method in Multiplayer. The retail Hellfire expansion has no standard multiplayer menu."],
  "eden-daoc-net-fight-for-your-realm": ["Eden: Dark Age of Camelot","Choose the same realm before making characters. Share character names with your party.","Meet in the same starting area and invite the other characters to your group."],
  "enshrouded": ["Enshrouded","Have the host share the server name and access password privately with the party.","Open Play, then Join, and search for that server. Use the password for your assigned role."],
  "eve-online": ["EVE Online","Share a solar system and the full station name. Wait until the other pilots appear in Local.","Right-click a pilot in Local and choose Invite to Fleet. Check the fleet roster and agree on the next gate before undocking."],
  "fishing-planet": ["Fishing Planet","Add each other in Fishing Planet and pick a waterway everyone has unlocked.","Create a Friends Only room. Friends should select that room at the same waterway before choosing a fishing spot."],
  "fistful-of-frags": ["Fistful Of Frags","Choose a server and share its name and map.","Find it in the server browser and join the same match."],
  "goose-goose-duck": ["Goose Goose Duck","Have one player create a private game.","Send the room code to the party and use it to join."],
  "grand-theft-auto-v": ["Grand Theft Auto V","Use the same GTA Online version as your friends. Have the host create an invite-only session.","Invite the party from the in-game friends list. Enhanced and Legacy use separate sessions."],
  "grand-theft-auto-v-legacy": ["Grand Theft Auto V Legacy","Enter GTA Online on the Legacy version. Have the host create an invite-only session.","Use the in-game friends list to invite the party. Enhanced and Legacy use separate sessions."],
  "hearthstone": ["Hearthstone","Add your opponent as a Battle.net friend in the same region.","Challenge them from the friends list and agree on a format."],
  "marvel-rivals": ["Marvel Rivals","Open the friends panel and add your teammates using their in-game names.","Invite them to your team and agree on a mode before queuing."],
  "mechwarrior-living-legends": ["MechWarrior: Living Legends","Use the same MWLL release. Pick a server with enough open slots and post its name and map.","Open the server browser, locate that match and join. Check team assignments before spawning."],
  "microsoft-allegiance": ["Microsoft Allegiance","Open the same FreeAllegiance lobby and agree on a mission with room for everyone.","Select that mission and request a team. Confirm team assignments before launching."],
  "monster-hunter-frontier": ["Monster Hunter Frontier","Check that everyone uses the same community server and compatible client. Meet in the same world and land.","Agree on a quest at Mezeporta Plaza. Have one hunter post it and the others join before departing."],
  "no-more-room-in-hell": ["No More Room In Hell","Choose an open server with enough free slots.","Share the server name and map, then join from the in-game server browser."],
  "omega-strikers": ["Omega Strikers","Invite teammates from the in-game friends list.","Wait for everyone to join the group before queuing."],
  "openspades": ["OpenSpades","Share the server address and port with your party.","Open the server browser, enter the address and port in the direct connection field, then connect."],
  "palworld": ["Palworld","Share the dedicated server address and game port with the party.","Open Join Multiplayer Game and enter the address and port. For a player-hosted co-op world, use the host's invitation code instead."],
  "pokemon-dawn-of-darkness": ["Pokemon Dawn of Darkness","Log into the same game world. Share trainer names in the party.","Pick a town everyone has reached and meet at its Pokemon Center. This party coordinates players in the shared world."],
  "populous-reincarnated": ["Populous Reincarnated","Sign into the Reincarnated Matchmaker. Share the hut number with your party.","Double-click an open position in that hut. Agree on teams and a map before the host starts."],
  "project-reality-bf2": ["Project Reality: BF2","Start the same Project Reality release and join the same server.","Check the server rules before joining the same squad."],
  "project-zomboid": ["Project Zomboid","Use the same Project Zomboid branch as the server. Open Join and add the server to Favorites using its address and port.","Use your own character account credentials and the server password if required. Accept the server's Workshop downloads before entering the world."],
  "risk-of-rain-2": ["Risk Of Rain 2","Have one player create a multiplayer lobby.","Invite the group through the platform friends list. Match crossplay settings and mods."],
  "rust": ["Rust","Copy the host and port shared by your party.","On PC, open the F1 console and enter client.connect followed by that address and port."],
  "ryzom": ["Ryzom","Share character names and choose a meeting spot on Atys. Leave your old team before accepting a new invitation.","The leader types /invite followed by each character’s name. Check the team list before setting out. Only the leader can add more players."],
  "s-t-a-l-k-e-r-clear-sky": ["S.T.A.L.K.E.R.: Clear Sky","Match patch versions and multiplayer mods. Pick a reachable Clear Sky server and share its name and current map.","Open Multiplayer and join the same server. Check team assignments in the match."],
  "satisfactory": ["Satisfactory","Open Server Manager, select Add Server, and enter the host's address and port.","Select that server and choose Join Game. Use the player password if the factory is private."],
  "seven-kingdoms-ancient-adversaries": ["Seven Kingdoms: Ancient Adversaries","Use the same 7KAA version and sign in through the 7kfans.com multiplayer service.","Have one player create a listed game. Share the game name and join it through that service."],
  "sky-children-of-the-light": ["Sky: Children of the Light","Exchange a Sky Code privately and accept the friendship in Sky.","Meet at Home. Select your friend in the Friend Constellation and travel to them once their area is accessible to you."],
  "star-conflict": ["Star Conflict","Pick one host. Start the Steam version on that PC and wait for its local server to finish loading. The host signs in to localhost.","Friends need the host’s reachable server address. Selecting localhost on another PC opens a separate server. Return to the same host for your pilot progress."],
  "star-trek-online": ["Star Trek Online","Invite the other captains to a team. Share the map name and instance number shown by the minimap.","Use the instance selector beside the map name to find your teammates. Check again after changing maps and wait for the team before starting a mission."],
  "star-wars-empire-at-war-gold-pack": ["Star Wars: Empire at War Gold Pack","Use the same multiplayer service and pick either Empire at War or Forces of Corruption. Match active mods.","On Steam, create an online game and share the lobby name. Join the same lobby and choose sides."],
  "star-wars-jedi-knight-jedi-academy": ["Star Wars Jedi Knight: Jedi Academy","Start Jedi Academy multiplayer on matching versions.","Select the same server in the browser and check that everyone has the required maps."],
  "steel-legions": ["Steel Legions","Use the same server and empire to play on the same side.","Share your position and mission in party chat. Meet on the map before starting the objective."],
  "supreme-commander-gold-edition": ["Supreme Commander Gold Edition","Choose Supreme Commander or Forged Alliance together. Use the same service and match mods.","Create a multiplayer game and send the lobby name. Join that lobby, pick factions and ready up."],
  "sven-co-op": ["Sven Co-op","Pick a server with room for everyone. Check the current level before choosing a campaign already in progress.","Share the server name and map. Join through the server browser and let everyone finish any custom map downloads before moving on."],
  "swat-4-gold-edition": ["SWAT 4 Gold Edition","Agree on SWAT 4 or The Stetchkov Syndicate and match game versions and mods.","Share the reachable server address privately. Choose Join Game, then Direct IP, and enter the address."],
  "the-ur-quan-masters": ["The Ur-Quan Masters","Use matching netplay builds. In Super Melee, make the remote side a network player.","One player waits for an incoming connection. The other enters the agreed host and port, then selects Connect to remote host."],
  "ultimate-chicken-horse": ["Ultimate Chicken Horse","Host an online lobby and share the invitation code privately.","Use the code to join the same lobby before choosing a level."],
  "heavy-gear": ["Heavy Gear", "Start the same HG1 Redux release and create a pilot. Use LAN on a shared local network or open the Internet browser.", "Agree on a server and map before joining. If the public list is empty, arrange a local LAN game."],
  "heavy-gear-ii": ["Heavy Gear II", "Match HG2 Redux versions and active mods. Choose the same multiplayer service and agree on a room name.", "Have one pilot create the match and the others join it. Co-op allows five pilots total, Duelist two."],
  "mechwarrior-3": ["MechWarrior 3","Make sure everyone selects the same edition. UnMech3 and the original PC release are separate clients.","Open Multiplayer and agree on a match with your party."],
  "unmech3": ["UnMech3","Update UnMech3 on every PC and finish importing the required original MechWarrior 3 assets.","Open multiplayer and agree on the same available match and map. Check that everyone has connected before starting."],
  "unreal-tournament": ["Unreal Tournament","Agree on a game version and share the server address with the party.","Use Open Location in the original Unreal Tournament client to enter the address."],
  "valheim": ["Valheim","Open Start Game, select your character, and choose Join Game.","Add the server by its address and port, or enter the join code from a crossplay host. Use the world password when prompted."],
  "villagers-and-heroes": ["Villagers And Heroes","Choose characters on the same server.","Meet in the same zone and invite the other players to a group."],
  "warfork": ["Warfork","Choose a server and share its name and game type.","Open the in-game browser and join that server."],
  "mechwarrior-2-mercenaries": ["MechWarrior 2: Mercenaries","Use the same release of the game on every PC.","Open MercNet and choose a network game. One player hosts and the others join."],
  "warframe-mobile": ["Warframe Mobile","Check that cross-platform play is enabled when mixing devices.","Invite the other Tenno to your squad before selecting a mission."],
  "widelands": ["Widelands","Use the same version and matching add-ons. One player hosts a game in the Internet lobby.","Share the room name and join it from the lobby. Pick starting positions before launching."],
  // https://www.playtyr.com/patch-notes/tyr-patch-notes-2026-02-28
  "tyr": ["Tyr", "Have the leader create a custom game and choose the map.", "Share the invite code in party chat. Join by code and check teams before the leader starts."],
  // https://tinywind.io/wiki/briefing
  "tinywind": ["TinyWind","Open PvP Cove and choose Duel Arena. Ranked matchmaking picks your opponent, so friends may enter different duels.","After each duel, open Duel History to compare results with your party. The ladder shows your overall rating."],
  // https://docs.jj2.plus/guide_joinserver.php
  "jazz-jackrabbit-2-collection": ["Jazz Jackrabbit 2 Collection", "Launch the same JJ2+ version. Have one player start a listed Internet game.", "Share the server name in party chat and join it from the Internet Play list."],
  "poolsim": ["PoolSim","Choose Online and invite a friend instead of entering matchmaking.","Send the invitation link to your opponent in a private party. Open it in a browser to join the same table."],
  "theotown": ["TheoTown","Pick an online region with space for each builder. Share its name and agree on neighboring plots.","Open the same region and claim separate plots. Each player builds their own city and syncs changes with the region."],
  "umamusume-pretty-derby": ["Umamusume: Pretty Derby","Use the same regional service. Open Room Match and have one trainer host a race with the agreed conditions.","Share the Race ID in party chat. Choose Join in Room Match, enter that ID and register eligible runners before the deadline."],
  "sport-animals": ["Sport Animals","Pick the same sport and open an online lobby. Tell the group which lobby you joined.","Invite friends through the game or join the same public lobby. Confirm everyone is present before starting."],
  "defilade": ["Defilade","Agree on the map and co-op mode. Have one player host and share the match details.","Join the same match and confirm everyone is on the west side for co-op. Finish preparations together before starting the waves."],
  "drift-legends-2": ["Drift Legends 2","Use compatible builds with live online rooms. Agree on the same room and track.","Meet in that room and confirm the other drivers are visible. Ghost competitions compare recorded runs instead."],
  minecraft: ["Minecraft", ...minecraftPartySteps()],
};

// Only clients with direct addressing. NetBird cannot forward LAN broadcasts.
const optionalLan = new Map<string, string[]>([
  // https://wiki.playstaxel.com/Starting_a_Server
  ["staxel", [
    "The farm owner starts the server in the Staxel Server Wizard. Leave Public off for your private network and select the world you want to keep.",
    "In Multiplayer, join the host's NetBird IPv4 address using the server port (normally 38465). Use the same mods as the host.",
  ]],
  ["quake-iii-arena", [
    "On matching versions, open Multiplayer and create a server. Choose a map everyone has and keep Dedicated set to No so the host can play.",
    "Friends open the console and enter /connect followed by the host's NetBird IPv4 address and game port (normally 27960).",
  ]],
  ["heavy-gear-ii", [
    "Match Redux versions and mods, then connect every PC to PlayBound Connect. The host opens HG2 Redux Server Launcher.exe and selects the reachable NetBird IPv4 interface and UDP 23157.",
    "Start Server and wait for Online. With the game closed, share bootserv.txt from Client Files privately. Each guest backs up Game/bootserv.txt and replaces it with that file.",
    "Keep the service running. Launch HG2 Redux, create a multiplayer match and join the same room. Restore the original bootstrap file after the session."
  ]],
  ["among-us", [
    "Everyone: use the same game version and wait for PlayBound Connect before opening Local.",
    "Host: in Local, choose Create Game and stay in the lobby.",
    "Friends: open Local and select the host's name. If discovery fails, switch to an online party and share a private code in the same region.",
  ]],
  // https://wiki.uqm.stack.nl/Netplay_howto
  ["the-ur-quan-masters", [
    "Match game versions. In Super Melee, set the remote side to Net. The leader waits for an incoming connection and shares their NetBird IPv4 address and port.",
    "The other player enters that address in Host, matches the port and selects Connect to remote host."
  ]],
  // https://steamcommunity.com/app/265630/discussions/0/3176729019413931607/
  ["fistful-of-frags", [
    "Enable the developer console in Keyboard settings under Advanced. The host chooses Create Server, selects a map and sets a password before starting.",
    "Share the host's NetBird IPv4 address and password privately. Guests open the console and run connect <host-ip> using that address. Include :port for a custom server port.",
    "If the server limits LAN clients to the same subnet, use the public server browser together instead."
  ]],
  ["jazz-jackrabbit-2-collection", [
    "Use matching JJ2+ builds. Start a network game and share the host's NetBird IPv4 address and game port privately.",
    "Join by IP in JJ2+. If the server is missing from the list, launch JJ2+ with -connect followed by the address and port, for example -connect <address>:<port>."
  ]],
  ["star-wars-empire-at-war-gold-pack", [
    "Use matching LAN-capable builds. Choose the same game or expansion and mods. Host a LAN game and share the leader's NetBird IPv4 address.",
    "Join by Direct IP using that address. If your build only offers Steam multiplayer, switch the party to In-game lobby."
  ]],
  ["minecraft", [
    "Match editions. In Java, open the world to LAN and share the NetBird IPv4 address and the port printed in chat. For Bedrock on Windows, use a running Bedrock server and its port.",
    "In Java, choose Multiplayer and Direct Connection, then enter address:port. In Bedrock, choose Play, Servers, Add Server and enter the address and port separately."
  ]],
  // https://github.com/widelands/widelands/blob/master/src/ui/fsmenu/netsetup_lan.cc
  ["widelands", [
    "Match Widelands versions and add-ons. In Multiplayer, open the LAN screen, enter a player name and host a game. Send the host's NetBird IPv4 address to the party.",
    "Guests enter a player name and type the host's NetBird address in the LAN hostname field. Choose Join Game even if the list is empty, then pick a starting position.",
  ]],
  // https://github.com/dxx-rebirth/dxx-rebirth#multiplayer
  ["descent", [
    "Use D1X-Rebirth on every PC with the same Descent mission. Host a UDP game and share your NetBird IPv4 address and game port (default 42424).",
    "Choose Join Game Manually in the multiplayer menu. Enter the host's NetBird address and matching port instead of waiting for the game to appear in the local list.",
  ]],
  // https://swat4docs.gitlab.io/docs/nav/hostserver.html
  ["swat-4-gold-edition", ["Use the same maps and launch either SWAT 4 or The Stetchkov Syndicate together. The leader hosts a LAN game and shares their NetBird IPv4 address and game port (normally 10480).","In Join Game, choose Direct IP and enter the leader's NetBird address and game port. The query port is separate."]],
  // https://www.pcgamingwiki.com/wiki/Jedi_Academy
  ["star-wars-jedi-knight-jedi-academy", ["Start Jedi Academy multiplayer with matching mods. The leader creates a non-dedicated LAN server and shares their NetBird IPv4 address and game port (normally 29070).","Open the multiplayer console and enter /connect address:port using the leader's NetBird details."]],
  // https://www.pcgamingwiki.com/wiki/Ut1999
  ["unreal-tournament", ["Use matching Unreal Tournament (1999) builds. The leader starts a multiplayer game and shares their NetBird IPv4 address and port (normally 7777).","Choose Multiplayer > Open Location and enter the leader's NetBird address and port."]],
  // https://www.pcgamingwiki.com/wiki/Supreme_Commander%3A_Forged_Alliance
  ["supreme-commander-gold-edition", ["Everyone must launch the same game. For Forged Alliance, the leader hosts under Multiplayer > LAN and shares their NetBird IPv4 address.","Use Direct Connect with the leader's NetBird address. Match the host's patch, map and mods before readying up."]],
  // https://7kfans.com/play.html
  ["seven-kingdoms-ancient-adversaries", ["Use matching 7KAA builds. One player creates a multiplayer game and shares their NetBird IPv4 address.","Choose a direct connection and enter the leader's NetBird address. Choose your kingdom before the leader starts."]],
  // https://device.report/m/d80f930b4afb24c5f45e3a770cbe71fe5c16822777d1ec27ed042e2a4cd52867
  ["s-t-a-l-k-e-r-clear-sky", ["Match patches and mods. The leader creates a local multiplayer game with Public Server off and shares their NetBird IPv4 address and port.","In Multiplayer choose Direct IP and enter the leader's NetBird details. Enter the server password if prompted."]],
]);

nativeLobbies["populous-the-beginning"] = [
  "Populous: The Beginning",
  "Install PopRe Matchmaker once and choose your GOG Populous folder. Then open Matchmaker, sign in and join the same lobby as your party leader.",
  ...nativeLobbies["populous-reincarnated"].slice(1),
];

// These instructions apply only to the selected online client in editionPartyClients.
// https://github.com/kjk-engine/kjk/blob/main/README.md
nativeLobbies["star-wars-knights-of-the-old-republic"] = [
  "KJK Co-op",
  "Everyone needs the same KJK version, game and enabled mods. Up to three people can play together.",
  "The player keeping the save chooses Host, then starts a new game or loads a save. Share the lobby code in party chat.",
  "Choose Join, enter the code and type your name. Press Y when you’re ready to leave an area.",
];
nativeLobbies["star-wars-knights-of-the-old-republic-ii-the-sith-lords"] = nativeLobbies["star-wars-knights-of-the-old-republic"];
// https://www.wingcommanderrtx.com/manual/
nativeLobbies["wing-commander-35th-anniversary-edition"] = [
  "Wing Commander RTX",
  "Open Wing Commander RTX. In the bar or barracks, press F9 or choose Co-op from Options.",
  "One pilot hosts and shares the four-letter code in party chat. Join by code and enter the host’s password if the lobby is locked. Up to four pilots can fly.",
];
// https://lunamultiplayer.com/
nativeLobbies["kerbal-space-program"] = [
  "Luna Multiplayer",
  "Launch Luna Multiplayer with matching KSP, Luna and mod versions. Leave the original single-player copy closed.",
  "Pick a server with enough room in Luna’s server list. Share its name in party chat and join the same server. Check the game mode before spending shared funds or science.",
];

const guidedParties = Object.fromEntries(
  Object.entries(nativeLobbies).map(([gameSlug, [title, ...inGameSteps]]) => [gameSlug, {
    gameSlug, title,
    ...(optionalLan.has(gameSlug) && { virtualLan: { inGameSteps: optionalLan.get(gameSlug), ...(gameSlug === "among-us" && {requiresBroadcast:true}) } }),
    tier: "tier3_official", adapterType: "official", protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps },
  } satisfies GameMultiplayerAdapter])
);

export const MULTIPLAYER_ADAPTERS: Record<string, GameMultiplayerAdapter> = {
  ...guidedParties,
  "scp-containment-breach": {
    gameSlug: "scp-containment-breach", title: "SCP: Containment Breach",
    tier: "tier3_official", adapterType: "official", protocol: "official",
    notes: "Select Multiplayer or Labrat in Steam. The original game is single-player.",
  },
  firestorm: {
    ...guidedParties.firestorm,
    // UDK.exe <address>:<port>, https://wiki.totemarts.games/wiki/Command_Line
    client: { launchArguments: ["{host}:{port}"], inGameSteps: nativeLobbies.firestorm.slice(1) },
    notes: "PlayBound can run the Totem Arts dedicated server for a party. Without one, the party meets on a public server by name.",
  },
  "blastlane-racers": {
    gameSlug: "blastlane-racers",
    title: "Blastlane Racers",
    tier: "tier3_official",
    adapterType: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Open online multiplayer and group up with your Steam friends. Check all your friends are in before starting. Up to four people race, with CPU cars filling the field.",
        "For shared-screen racing instead, select Couch play in PlayBound. The host runs the game and remote players join the stream as controllers.",
      ],
    },
    notes: "The November 2026 release supports online PvP and four-player split-screen; it is no longer a couch-only title. No dedicated server package is documented.",
  },
  "resident-evil": {
    gameSlug: "resident-evil",
    title: "Resident Evil: SHATTERED",
    tier: "tier3_official",
    adapterType: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Everyone installs the same SHATTERED release and points its launcher to their own Resident Evil PC installation.",
        "Use SHATTERED's multiplayer controls to host and join the same session. PlayBound launches the edition; SHATTERED handles the connection.",
        "Use two players for the complete campaign. Three- and four-player support is experimental and does not cover the whole campaign.",
      ],
    },
    notes: "SHATTERED only; vanilla Resident Evil and Bio-Crisis are single-player. No verified standalone dedicated server package.",
  },
  "unfortunate-spacemen": {
    gameSlug: "unfortunate-spacemen",
    title: "Unfortunate Spacemen",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Install and update Unfortunate Spacemen in Steam on every PC.",
        "One player hosts through the game's multiplayer menu; everyone else joins that lobby or the same server using the in-game browser.",
      ],
    },
    notes: "Party launch uses the game's own networking. Dedicated tool 824240 is Windows-only and requires a distinct GSLT for every server; PlayBound provisioning remains unavailable until that runtime is installed and verified.",
  },
  ironwolf: {
    gameSlug: "ironwolf",
    title: "IronWolf: Free Non-VR Edition",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Launch the Free Non-VR Edition through Steam and use its cooperative multiplayer menu to join the same crew.",
        "Choose a mission available in the free edition. The paid VR edition's open-world mode is not included.",
      ],
    },
  },
  cityrt: {
    gameSlug: "cityrt",
    title: "CityRT",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "The host opens the city and shares its room invite link privately. Anyone with access could change the city.",
        "Open the link and check that you see the same map. If you can only watch, ask the host for permission to build.",
      ],
    },
  },
  librecorsa: {
    gameSlug: "librecorsa",
    title: "LibreCorsa",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      requiresRoomCode: true,
      inGameSteps: [
        "Open Multiplayer from the main menu or pause menu and choose Host a room.",
        "Share the room code or invite link in your party chat. Friends join that room from their desktop app or browser.",
      ],
    },
    notes: "The official service coordinates peer-to-peer racing. A self-hosted website/signalling backend is not a dedicated game-server binary.",
  },
  bombanana: {
    gameSlug: "bombanana",
    title: "BOMBANANA!",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "All three players need their own installed copy. Create a lobby in BOMBANANA! and invite the other two players through its multiplayer menu.",
        "Use the game's own voice chat during play so the blind, deaf and mute roles keep their intended restrictions.",
      ],
    },
  },
  "property-rush": {
    gameSlug: "property-rush",
    title: "Property Rush",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: ["Open Property Rush on Boardit and share the game's room invitation with your party. Each player joins in their own browser."],
    },
  },
  ballisticng: {
    gameSlug: "ballisticng",
    title: "BallisticNG",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Update to the same BallisticNG version and install any custom tracks or ships needed by your group.",
        "Create or join the same lobby in the multiplayer menu. For a shared copy, choose PlayBound's online couch mode and assign both players' controllers in-game.",
      ],
    },
    notes: "Native online play remains the default; two-player split-screen is optional. Dedicated mode requires the purchased game files and its shipped DedicatedServerExample.cfg; no unverified PlayBound hosting is advertised.",
  },
  "battle-drones": {
    gameSlug: "battle-drones",
    title: "Battle Drones",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Open Battle Drones and start an online duel or a four-player battle.",
        "Share the game's invite link with your opponent. In a four-player lobby, send each friend the link for their own seat.",
        "Keep the host's browser tab open for the whole match.",
      ],
    },
  },
  "bigboard-games": {
    gameSlug: "bigboard-games",
    title: "Bigboard",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      requiresRoomCode: true,
      inGameSteps: [
        "One player opens BIGBOARD.GAMES and starts a table. Send the table link or four-letter code in party chat.",
        "Open the link on your own phone or choose Have a code? and enter the code. Pick an online game once everyone is at the table. Tilt Run needs everyone together.",
      ],
    },
    notes: "Browser table service with touch controls. Each player uses their own device; do not route this through PC couch streaming or a PlayBound dedicated server.",
  },
  "initial-unity": {
    gameSlug: "initial-unity",
    title: "Initial Unity: Reborn",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Everyone must use the same current Initial Unity: Reborn release.",
        "Choose an online battle together and confirm the other driver’s name and course. A time attack ghost is a recorded run.",
      ],
    },
    notes: "Official project documents online head-to-head battles. No documented dedicated-server package or direct-IP launch arguments.",
  },
  "double-dragon-trilogy": {
    gameSlug: "double-dragon-trilogy",
    title: "Double Dragon Trilogy",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: ["Launch Double Dragon Trilogy on both PCs and use the game's multiplayer menu to play online together."],
    },
    notes: "Two-player native online and local co-op. Choose couch streaming in PlayBound to share the host's copy with a remote controller.",
  },
  "dragons-dogma-online": {
    gameSlug: "dragons-dogma-online",
    title: "Dragon's Dogma Online",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Everyone must select the same edition: LegacyDDON and Dogma Rising are separate community services with separate accounts and characters.",
        "Complete that edition's launcher updates and sign in, then meet on the same server/channel and invite your friends using the game's party menu.",
      ],
    },
    notes: "Party launch and coordination only. The selected community edition runs its own network; PlayBound does not provision or bridge these servers.",
  },
  "city-of-heroes-homecoming": {
    gameSlug: "city-of-heroes-homecoming",
    title: "City of Heroes: Homecoming",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Update through the Homecoming launcher and sign in with your game account. Pick characters on the same shard and meet in the same zone.",
        "Choose one team leader. Have them select each character and choose Invite to Team. Check the team window for everyone’s name.",
      ],
    },
    notes: "Homecoming operates the servers. PlayBound provides launch and party coordination, not private hosting or cross-shard matchmaking.",
  },
  "planetside-2": {
    gameSlug: "planetside-2",
    title: "PlanetSide 2",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Update the game and sign in with your Daybreak account.",
        "Choose the same PC server and faction, then invite your friends to an in-game squad.",
      ],
    },
    notes: "Publisher-operated worlds only. PlayBound coordinates the party; it does not host a server, bypass queues, or automatically join a squad.",
  },
  "far-cry": {
    gameSlug: "far-cry",
    title: "Far Cry",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: false,
      hostPort: 49001,
      inGameSteps: [
        "Use the same Far Cry patch and map files as the leader.",
        "Leader: open Multiplayer, select LAN and create the game.",
        "Friends: join by Direct IP using the leader’s PlayBound network address. On older builds, open the console and type \\connect followed by a space and that address.",
      ],
    },
  },
  "return-to-castle-wolfenstein": {
    gameSlug: "return-to-castle-wolfenstein",
    title: "Return to Castle Wolfenstein",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: false,
      hostPort: 27960,
      inGameSteps: [
        "Select Multiplayer (WolfMP.exe) and use the same version and mod as the leader.",
        "Leader: create a LAN server and choose a map.",
        "Friends: open the multiplayer console and enter /connect followed by the leader's NetBird IPv4 address and port (normally 27960).",
      ],
    },
  },
  "f-e-a-r-platinum": {
    gameSlug: "f-e-a-r-platinum",
    title: "F.E.A.R. Platinum",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Leader: open FEARMP.exe and create a LAN game in F.E.A.R.",
        "Friends: PlayBound passes the leader's address to FEARMP.exe. If that does not connect, use Direct IP in the multiplayer menu.",
      ],
    },
    virtualLan: {
      requiresBroadcast: false,
      hostPort: 27888,
      inGameSteps: [
        "Everyone: install the same Platinum build. PlayBound launches FEARMP.exe for parties.",
        "Leader: create a LAN game from Multiplayer.",
        "Friends: enter the leader's PlayBound network address in F.E.A.R.'s Direct IP join screen; LAN browsing is optional.",
      ],
    },
    notes: "GOG says its original internet multiplayer service is disabled but LAN play remains available. PlayBound supplies the virtual LAN; F.E.A.R.'s own menus host and join. This is not a managed PlayBound dedicated server, and community master-server patches are not installed automatically.",
  },
  "soldier-of-fortune-platinum-edition": {
    gameSlug: "soldier-of-fortune-platinum-edition",
    title: "Soldier of Fortune: Platinum Edition",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: ["Open Multiplayer in Soldier of Fortune and connect to the host's address; use a matching Platinum 1.07f copy."],
    },
    virtualLan: {
      hostPort: 28910,
      inGameSteps: [
        "Leader: start a LAN game in Soldier of Fortune",
        "Friends: find the match in the LAN browser or enter the leader's PlayBound network address",
      ],
    },
    notes: "GOG's Platinum build supports LAN and direct IP through a virtual LAN party. The openMERC edition uses a separate, PlayBound-hosted dedicated server and requires matching openMERC clients; it is not network-compatible with the original 1.07f client.",
  },
  // These games expose LAN hosting in their own clients. Connect provides the
  // party network and launch; each game's menu remains responsible for joining.
  "battlefield-1942-anthology": {
    gameSlug: "battlefield-1942-anthology", title: "Battlefield 1942: World War II Anthology",
    tier: "tier1_improved", adapterType: "virtual-lan", protocol: "udp",
    virtualLan: { inGameSteps: ["Host: create a LAN game", "Friends: find the match in Battlefield 1942's LAN browser"] },
  },
  // FreeSpace Open's LAN games are found by UDP broadcast on 7808, so the
  // party needs the L2 overlay; FotG ships no dedicated server.
  "star-wars-fate-of-the-galaxy": {
    gameSlug: "star-wars-fate-of-the-galaxy", title: "Star Wars: Fate of the Galaxy", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    virtualLan: {
      requiresBroadcast: true,
      hostPort: 7808,
      inGameSteps: [
        "Everyone: select a pilot, then open Multiplayer from the main hall and choose LAN",
        "Host: create a game and pick the mission",
        "Friends: the host's game appears in the LAN game list; select it and join",
      ],
    },
    notes: "LAN only. Every player needs the same Fate of the Galaxy version from Knossos.",
  },
  "aneurism-iv": {
    gameSlug: "aneurism-iv", title: "ANEURISM IV", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    virtualLan: { inGameSteps: ["Host: start a LAN game in ANEURISM IV", "Friends: join the host from the LAN menu"] },
  },
  "stalker-anomaly": {
    gameSlug: "stalker-anomaly", title: "S.T.A.L.K.E.R. Anomaly — xrRazom Slim",
    tier: "tier1_improved", adapterType: "virtual-lan", protocol: "udp",
    virtualLan: { inGameSteps: [
      "Everyone: install xrRazom Slim 1.5 with matching mods, quit Steam completely and join PlayBound Connect before launching.",
      "Set a unique name in Settings → xrRazom Co-op → Player. Keep it for this campaign.",
      "Host: under Hosting enable Host session on game start, disable Host via Steam ID, then start or load a game. Save before quitting.",
      "Friends: wait for the host to load, choose Connect to Session and paste the host’s PlayBound Connect IP. Select Join.",
    ] },
  },
  "stardew-valley": {
    gameSlug: "stardew-valley", title: "Stardew Valley", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    virtualLan: {
      requiresBroadcast: false, hostPort: 24642,
      inGameSteps: [
        "The farm owner opens Co-op, then Host. Each new farmhand needs an unclaimed cabin. Robin can build extra cabins on an existing farm.",
        "Friends open Co-op, choose Join LAN Game and enter the farm owner's NetBird IPv4 address. Save together by sleeping before the host quits.",
      ],
    },
  },
  starbound: {
    gameSlug: "starbound", title: "Starbound", tier: "tier1_improved",
    // https://starbounder.org/Guide:Setting_Up_Multiplayer
    adapterType: "virtual-lan", protocol: "tcp",
    virtualLan: {
      requiresBroadcast: false, hostPort: 21025,
      inGameSteps: [
        "The host starts the Starbound dedicated server and leaves it running. Everyone launches the game with matching mods.",
        "Choose Join Game, pick a character and enter the host's NetBird IPv4 address. Use port 21025 unless the host changed it. On the host PC, use 127.0.0.1.",
      ],
    },
  },
  necesse: {
    gameSlug: "necesse", title: "Necesse", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    client: { inGameJoinPrompt: true, inGameSteps: ["Multiplayer → Join by IP; enter the PlayBound server address and port"] },
    virtualLan: { hostPort: 14159, inGameSteps: ["Host: open a world to LAN", "Friends: join the world from the LAN list"] },
  },
  "dont-starve-together": {
    gameSlug: "dont-starve-together", title: "Don't Starve Together", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    client: { inGameJoinPrompt: true, inGameSteps: ["Open Browse Games and look for the exact server name in your party. Check the world and required mods before joining."] },
    virtualLan: { hostPort: 10999, inGameSteps: ["Host: choose Host Game, select your world and start it in LAN mode. Share the world name with your party.", "Friends: open Browse Games and filter for LAN. Join the named world and check that everyone appears in the player list."] },
  },
  factorio: {
    gameSlug: "factorio", title: "Factorio", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    client: { inGameJoinPrompt: true, inGameSteps: ["Play → Multiplayer → Connect to address; enter the PlayBound server address and port"] },
    virtualLan: { hostPort: 34197, inGameSteps: ["Host: host a LAN game", "Friends: find it under Browse LAN Games"] },
  },
  terraria: {
    gameSlug: "terraria", title: "Terraria", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "tcp",
    client: { inGameJoinPrompt: true, inGameSteps: ["Multiplayer → Join via IP; enter the PlayBound server address and port"] },
    virtualLan: { inGameSteps: ["Host: Multiplayer → Host & Play", "Friends: Multiplayer → Join via IP, using the host's PlayBound network address"] },
  },
  "vintage-story": {
    gameSlug: "vintage-story", title: "Vintage Story", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "tcp",
    client: { inGameJoinPrompt: true, inGameSteps: ["Multiplayer → Direct connect; enter the PlayBound server address and port"] },
    virtualLan: { inGameSteps: ["Host: open the world to LAN", "Friends: join the world from the LAN list or use the host's PlayBound network address"] },
  },
  "arma-cold-war-assault-remastered": {
    gameSlug: "arma-cold-war-assault-remastered", title: "ARMA: Cold War Assault Remastered", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    host: { launch: true, port: 1985, protocol: "udp", binaryHint: "PoseidonServer", argsTemplate: ["--private", "--port", "{port}"] },
    client: { launchArguments: ["--connect", "{host}", "--connect-port", "{port}"], inGameSteps: ["Use the same Remastered version, edition and selected mods as the host. Pick a mission slot and ready up in the lobby."] },
    virtualLan: { requiresBroadcast: false, hostPort: 1985, inGameSteps: ["PlayBound starts the selected dedicated server on the host's PC. Choose a mission and role in the lobby.", "Friends: join using the host's PlayBound network address on port 1985."] },
    notes: "Remastered uses PoseidonGame and PapaBear networking. Classic ColdWarAssault clients cannot join it. AI slots and difficulty depend on the mission.",
  },
  "counter-strike-source": {
    gameSlug: "counter-strike-source", title: "Counter-Strike: Source", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    client: { launchArguments: ["+connect", "{host}:{port}"], inGameSteps: ["If the game opens at its menu, use the console: connect <PlayBound server address>:<port>"] },
    virtualLan: { hostPort: 27015, inGameSteps: ["Host: create a LAN server in-game", "Friends: find it in the LAN server browser or connect to the host's PlayBound network address"] },
  },
  "core-keeper": {
    gameSlug: "core-keeper", title: "Core Keeper", tier: "tier3_official",
    adapterType: "official", protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps: ["Select Join Game, then Join by IP. Enter the server address and port from your party.", "Match the server’s version and required mods before choosing a character."] },
    notes: "Dedicated server accepts direct IP connections; the game also supports a Game ID path.",
  },
  barotrauma: {
    gameSlug: "barotrauma", title: "Barotrauma", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    client: { inGameJoinPrompt: true, inGameSteps: ["Multiplayer → Direct Connect; enter the PlayBound server address and port"] },
    virtualLan: { requiresBroadcast: false, hostPort: 27015, inGameSteps: ["Host: Multiplayer → Host Server and start a game", "Friends: Multiplayer → Direct Connect; enter the host's PlayBound network address and port"] },
    notes: "The client can host a submarine game on the leader's PC; PlayBound can also run the separate dedicated server on its VPS. Guests join either room through Direct Connect.",
  },
  unturned: {
    gameSlug: "unturned", title: "Unturned", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "udp",
    client: { launchArguments: ["+connect", "{host}:{port}"], inGameSteps: ["If Unturned asks for an address, use the party server address in Connect."] },
    virtualLan: { inGameSteps: ["Host: start a LAN server", "Friends: find it in Unturned's LAN server list"] },
  },
  "rimworld-together": {
    gameSlug: "rimworld-together", title: "RimWorld Together", tier: "tier3_official",
    adapterType: "official", protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps: ["With the RimWorld Together mod installed, join the PlayBound server by address"] },
  },
  /*
   * Daggerfall Online plays on its own community servers, so PlayBound's part
   * is party launch and presence, like RimWorld Together above. Only the
   * daggerfall-online edition is networked; the party edition picker is pinned
   * to it in partyEdition.ts.
   */
  daggerfall: {
    gameSlug: "daggerfall", title: "Daggerfall", tier: "tier3_official",
    adapterType: "official", protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps: ["Open Daggerfall Online and join the server your party is using from its server list"] },
  },
  /*
   * Project Celeste revives Age of Empires Online on the Celeste team's own
   * servers; nothing is self-hostable. Like Daggerfall Online, PlayBound's part
   * is party launch and presence, and the in-game friends list does the rest.
   */
  "project-celeste": {
    gameSlug: "project-celeste", title: "Project Celeste", tier: "tier3_official",
    adapterType: "official", protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Sign in to Project Celeste, choose a civilization and share your in-game names with the party.",
        "Add each other as friends. The host picks a quest that allows co-op and invites the other player. For a competitive game, agree on a PvP match instead.",
      ],
    },
  },
  trackmania: {
    gameSlug: "trackmania", title: "Trackmania", tier: "tier3_official",
    virtualLan: { requiresBroadcast: true, inGameSteps: [
      "Host: use an account with local server access. In Local, choose Local Network, create a server and select the tracks.",
      "Friends: wait for Connect, then open Local Network and select the host's server. Check that your access level allows local network play.",
    ] },
    adapterType: "official", protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps: ["Find the PlayBound Trackmania room in-game after its dedicated-server account has been configured"] },
  },
  // ─── TIER 1: PlayBound Multiplayer Editions ───────────────────────────────

  /*
   * HoloCure's multiplayer mod (upstream v1.4.1) offers exactly two ways in:
   * a Steam friend lobby, and a LAN session bound to a network adapter you
   * pick in-game. Our build comes from itch and ships no Steamworks — the
   * game logs "Couldn't load Steam API dll" and disables Steam features — so
   * LAN is the only path that exists for us.
   *
   * There is no room code, no address field and no CLI join, which is why
   * this is not `playbound-native` and cannot be `managed-server`: there is
   * nothing to spawn and nothing to connect to. Connect instead puts the
   * whole party on one overlay segment and lets the mod find itself, which
   * the mod's own README endorses ("if you want to connect via VPN as a LAN
   * game, then choose the name of the VPN network adapter").
   */
  holocure: {
    gameSlug: "holocure",
    title: "HoloCure - Save the Fans!",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: {
      inGameJoinPrompt: true,
    },
    virtualLan: {
      requiresBroadcast: true,
      adapterFile: "MultiplayerMod/lastUsedNetworkAdapter",
      inGameSteps: [
        "Play → Multiplayer",
        "Use saved network adapter",
        "Host LAN Session (leader) or Join LAN Session (everyone else)",
        "If the controller stops navigating menus, use mouse/keyboard for lobby and level-ups",
        "Stagger weapon upgrades when possible — simultaneous picks can still be unstable",
      ],
    },
    notes:
      "Upstream mod, LAN-only for us. Connect supplies the shared segment; the mod does its own discovery.",
  },

  ysoccer: {
    gameSlug: "ysoccer",
    title: "YSoccer",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "custom",
    host: { port: 24500, protocol: "both" },
    client: {
      launchArguments: ["--connect={host}", "--tcp-port={port}", "--udp-port={port}"],
      inGameSteps: [
        "Both players need the PlayBound online client on Windows. The standalone YSoccer 19 game is for local play.",
        "Join the same server. The first player takes the home team. The second takes the away team and the match starts automatically.",
      ],
    },
    notes: "Current upstream KryoNet dedicated server; PlayBound builds the GPL client/server and joins directly.",
  },

  openclonk: {
    gameSlug: "openclonk",
    title: "OpenClonk",
    tier: "tier1_improved",
    /*
     * Peer-hosted, not virtual LAN.
     *
     * OpenClonk finds games on a LAN by broadcast — the binary is thick with
     * discovery, broadcast and UDP handling — which makes it look like a
     * virtual-LAN candidate. It is not: virtualLan.js is for games that "offer
     * no address to connect to", and OpenClonk offers one. It takes a --join
     * switch, so the launcher can hand a member the host's address directly and
     * skip the overlay entirely.
     */
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["--join={host}:{port}"],
    },
    selfHost: {
      // C4NetStdPortTCP in src/network/C4Network2.h. The UDP, discovery and
      // reference ports (11113/11114/11111) are for finding games on a LAN,
      // which a party reached by address does not need.
      port: 11112,
      protocol: "tcp",
      verified: true,
      inGameSteps: [
        "Host: Main menu → Start network game, then pick a scenario",
        "Friends: Click Join Game in the launcher",
      ],
    },
    notes:
      "Hosts from the game's own 'Start network game' menu entry; members join by address with --join. " +
      "No dedicated server on the VPS, so the leader's PC is the room.",
  },

  assaultcube: {
    gameSlug: "assaultcube",
    title: "AssaultCube",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "udp",
    host: {
      port: 28763,
      protocol: "udp",
      binaryHint: "ac_server",
      /*
       * Dedicated spawn args live in recipes.js (-c / -n / -f / -mlocalhost).
       * No argsTemplate: local launcher should not try to start ac_server on
       * the player's PC from a Connect template.
       */
    },
    client: {
      /*
       * main.cpp connectprotocol(): assaultcube://host[:port] becomes
       * `connect host port` after auth. Default game port is 28763; the
       * server also binds port+1 (28764) for info/ping.
       */
      launchArguments: ["assaultcube://{host}:{port}"],
    },
    selfHost: {
      port: 28763,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "Host: Multiplayer → Create → start the match (default UDP 28763)",
        "Friends: Click Join Game in the launcher",
      ],
    },
    notes:
      "Dedicated ac_server on the PlayBound VPS (ensure downloads the official Linux archive). " +
      "Peer host still works: the leader creates a server from Multiplayer; joiners use assaultcube://host:port.",
  },

  keeperfx: {
    gameSlug: "keeperfx",
    title: "KeeperFX",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "enet",
    client: {
      launchArguments: ["-connect", "{host}:{port}"],
    },
    notes: "ENET/UDP CLI -connect. No Linux dedicated on the PlayBound VPS yet — peer host.",
  },

  "c-dogs-sdl": {
    gameSlug: "c-dogs-sdl",
    title: "C-Dogs SDL",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "enet",
    client: {
      /*
       * Host with no port. --connect takes a bare address and the client scans
       * it: cdogs.c passes connectAddr.host to NetClientTryScanAndConnect,
       * which calls TryScanHost, and the port is never read from the flag.
       * "{host}:{port}" would hand ENet a string it cannot resolve.
       */
      launchArguments: ["--connect={host}"],
    },
    /*
     * Deliberately no selfHost block.
     *
     * canSelfHost checks adapter.selfHost first and returns its `verified`
     * flag outright, so declaring one here with verified:false would *disable*
     * self-hosting rather than describe it. Without the block the next rule
     * applies — a direct-ip adapter is peer-hosted by definition, and hosting
     * is simply how the game already works — which is the accurate answer for
     * an ENet listen server.
     *
     * The `verified` flag is for managed-server games where a client's Host
     * button has to be seen to be believed. That is not this: there is no
     * server binary to be uncertain about.
     *
     * The listen port is 34219 (NET_DEFAULT_LISTEN_PORT in src/cdogs/config.c,
     * config key ListenPort). It is recorded here rather than in a selfHost
     * block because party members reach the host over the overlay, which needs
     * no port mapping.
     */
    notes:
      "ENet, built into the client — release 2.4.0 ships no server binary, so the leader's PC " +
      "is the room and there is nothing for the VPS to run. Joins go over the party's overlay " +
      "address because a bare home connection will not accept inbound on 34219. Upstream marks " +
      "--connect Experimental; up to 4 players, co-op and deathmatch.",
  },

  // Co-op Edition only; the Remaster itself is single-player (see hostModes.ts).
  // One exe is both client and headless server. Every client joins by address,
  // the leader included, so nobody opens the mod's own lobby menus.
  "star-wars-dark-forces-remaster": {
    gameSlug: "star-wars-dark-forces-remaster",
    title: "Dark Forces Co-op Edition",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "tcp",
    client: {
      launchArguments: ["-gDark", "--coop-join", "{host}:{port}", "--coop-ready-as", "{shortName}"],
    },
    host: {
      port: 33101,
      protocol: "tcp",
      binaryHint: "DarkForcesCoop.exe",
      argsTemplate: ["-gDark", "--coop-dedicated", "DedicatedCampaign.cfg"],
      configFile: "DedicatedCampaign.cfg",
      configKeys: ["port", "bind", "mission", "difficulty", "lives", "friendly_fire"],
      // The shipped file listens on 127.0.0.1, which friends cannot reach.
      configValues: { bind: "0.0.0.0" },
      leaderJoins: true,
    },
    virtualLan: { requiresBroadcast: false, hostPort: 33101 },
    notes: "Launch options and config keys read from the v0.2.0 source. The server starts the mission when two players are ready; others can join while it runs.",
  },

  morrowind: {
    gameSlug: "morrowind",
    title: "The Elder Scrolls III: Morrowind",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["--connect={host}:{port}"],
    },
    host: {
      port: 25565,
      protocol: "udp",
      binaryHint: "tes3mp-server",
      argsTemplate: [],
      configFile: "tes3mp-server-default.cfg",
      configKeys: ["port", "hostname", "maximumPlayers", "password"],
      scriptConfigFile: "server/scripts/config.lua",
      scriptConfigKeys: ["gameMode"],
    },
    selfHost: {
      port: 25565,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "Host: run tes3mp-server (or use PlayBound dedicated / local host)",
        "Friends: Join Game in the launcher, or connect with --connect=host:port",
      ],
    },
    notes: "TES3MP client and dedicated server with managed local configuration.",
  },

  tes3mp: {
    gameSlug: "tes3mp",
    title: "TES3MP",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["--connect={host}:{port}"],
    },
    notes: "TES3MP needs game data on the host; not auto-provisioned on the VPS yet.",
  },

  "warzone-2100": {
    gameSlug: "warzone-2100",
    title: "Warzone 2100",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "custom",
    host: {
      port: 2100,
      protocol: "both",
      binaryHint: "warzone2100",
      argsTemplate: [
        "--autohost=playbound",
        "--gameport={port}",
        "--startplayers=1",
        "--headless",
        "--nosound",
      ],
    },
    client: {
      inGameJoinPrompt: true,
      inGameSteps: ["Multiplay", "Join Game", "IP / Direct", "Paste Address"],
    },
    notes: "Native IP hosting and automated VPS dedicated server. Joins via in-game IP menu.",
  },

  mindustry: {
    gameSlug: "mindustry",
    title: "Mindustry",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "custom",
    host: {
      port: 6567,
      protocol: "both",
      binaryHint: "server-release.jar",
    },
    client: {
      inGameJoinPrompt: true,
    },
    notes: "Java headless server on VPS with direct IP in-game client connect.",
  },

  marathon: {
    gameSlug: "marathon",
    title: "Marathon / Aleph One",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    client: {
      launchArguments: ["-connect", "{host}:{port}"],
    },
    notes: "Aleph One peer host with CLI -connect for up to 8 players.",
  },

  "marathon-2": {
    gameSlug: "marathon-2",
    title: "Marathon 2 / Aleph One",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Launch Marathon 2 with matching scenario files. One player chooses Gather Network Game.",
        "Friends choose Join Network Game and select the gatherer or enter the host address. The gatherer accepts the players and starts the match.",
      ],
    },
    notes: "Aleph One uses a player gatherer for up to eight players, including when a relay hub is used.",
  },

  alephone: {
    gameSlug: "alephone",
    title: "Aleph One (Marathon Trilogy)",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    client: {
      launchArguments: ["-connect", "{host}:{port}"],
    },
    notes: "Aleph One peer host with CLI -connect for up to 8 players.",
  },

  "aleph-one": {
    gameSlug: "aleph-one",
    title: "Aleph One",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    client: {
      launchArguments: ["-connect", "{host}:{port}"],
    },
    notes: "Aleph One peer host with CLI -connect. No VPS dedicated recipe yet.",
  },

  hedgewars: {
    gameSlug: "hedgewars",
    title: "Hedgewars",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "custom",
    host: {
      port: 46631,
      protocol: "both",
      binaryHint: "hedgewars-server",
      argsTemplate: ["-p", "{port}"],
    },
    client: {
      inGameJoinPrompt: true,
    },
    notes: "Automated VPS hedgewars-server daemon.",
  },

  triplea: {
    gameSlug: "triplea",
    title: "TripleA",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "tcp",
    host: {
      port: 3303,
      protocol: "tcp",
      binaryHint: "triplea.jar",
    },
    client: {
      launchArguments: ["-Dserver.address={host}", "-Dserver.port={port}"],
    },
    notes: "Turn-based Java network engine with CLI server parameters.",
  },

  openttd: {
    gameSlug: "openttd",
    title: "OpenTTD",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "custom",
    host: {
      port: 3979,
      protocol: "both",
      binaryHint: "openttd",
      argsTemplate: ["-D", "0.0.0.0:{port}"],
    },
    client: {
      launchArguments: ["-n", "{host}:{port}"],
    },
    notes: "Automated dedicated server instance with -n CLI connect.",
  },

  openra: {
    gameSlug: "openra",
    title: "OpenRA",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "custom",
    host: {
      port: 1234,
      protocol: "tcp",
      binaryHint: "OpenRA.Server",
      argsTemplate: ["Server.ListenPort={port}"],
    },
    client: {
      /*
       * Game.Mod is not optional here. OpenRA's ra / cnc / d2k are separate
       * games on one engine, the server is started with an explicit mod, and a
       * client that does not name one joins with whatever it last had open —
       * which the server then rejects as "running an incompatible mod", even
       * when both sides are on the same engine version.
       */
      launchArguments: ["Game.Mod={mod}", "Launch.Connect={host}:{port}"],
    },
    notes: "Dedicated C&C server engine with settings argv CLI connect.",
  },

  "earth-2140-trilogy": {
    gameSlug: "earth-2140-trilogy",
    title: "Earth 2140 Trilogy",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "custom",
    host: {
      port: 1234,
      protocol: "tcp",
      binaryHint: "OpenRA.Server",
      argsTemplate: ["Server.ListenPort={port}", "Game.Mod=e2140"],
    },
    client: {
      launchArguments: ["Game.Mod=e2140", "Launch.Connect={host}:{port}"],
    },
    notes: "OpenE2140 portable — Game.Mod must be e2140, never stock OpenRA ra.",
  },

  opents: {
    gameSlug: "opents",
    title: "OpenTS",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    host: {
      port: 1234,
      protocol: "udp",
      binaryHint: "Game",
      argsTemplate: ["-DATADIR=Run"],
    },
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "From the main menu, click Network",
        "Host: Click New to configure map, starting credits, and tech level, then click Host",
        "Friends: Click Network — the host's game appears in the lobby list; click Join",
        "Select your faction (GDI, Nod) and color, then the host clicks Start Game",
      ],
    },
    selfHost: {
      port: 1234,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "PlayBound Launcher maps UDP port 1234 via UPnP / NAT-PMP",
        "Host launches OpenTS and selects Network → New",
        "Friends select Network to find the host across the shared network segment",
      ],
    },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Party members share the PlayBound virtual network overlay",
        "Host: Select Network → New to host the match",
        "Friends: Select Network to find the host in the local lobby list",
      ],
    },
    notes:
      "Command & Conquer: Tiberian Sun engine reconstruction. Operates over peer-to-peer UDP broadcast on port 1234. Supported via PlayBound Virtual LAN overlay and self-hosted UPnP port mapping.",
  },

  /*
   * 0 A.D. lived here twice, byte-identical under "0-ad" and "0ad". The
   * catalog publishes it as "0ad", so that is the entry kept; "0-ad" — the
   * spelling HOSTABLE_GAMES and the agent's recipes use — resolves through
   * ADAPTER_SLUG_ALIASES below. Two copies of the same config is how the two
   * halves of a game's setup drift apart, which is exactly what hid the
   * dedicated-server bug.
   */

  "battle-for-wesnoth": {
    gameSlug: "battle-for-wesnoth",
    title: "Battle for Wesnoth",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "tcp",
    client: {
      launchArguments: ["--host", "{host}:{port}"],
    },
    notes: "Uses Wesnoth's own lobby / wesnothd; not apt-installable on Ubuntu 24.04 VPS.",
  },

  /*
   * BZFlag was hosted before it was declared.
   *
   * It has been in HOSTABLE_GAMES with a spawn recipe and a connect line for a
   * while, and install.sh both installs `bzflag-server` and masks the distro
   * unit so PlayBound's rooms own the port. What was missing was this row — so
   * getMultiplayerAdapter fell through to its synthetic `official` default,
   * which means "the game's own network stays theirs" and is the opposite of
   * what actually happens.
   *
   * The port is 5155 rather than BZFlag's default 5154 for the same reason the
   * recipe uses that range: the distro service commonly owns 5154.
   */
  bzflag: {
    gameSlug: "bzflag",
    title: "BZFlag",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "udp",
    host: {
      port: 5155,
      protocol: "both",
      binaryHint: "bzfs",
      // -offa is open free-for-all; +s seeds super flags, -mp caps players.
      argsTemplate: ["-p", "{port}", "-offa", "-q", "-j", "+r", "+s", "10", "-mp", "8"],
    },
    client: {
      // The client takes the server as a bare positional argument.
      launchArguments: ["{host}:{port}"],
    },
    selfHost: {
      port: 5155,
      protocol: "both",
      verified: true,
      inGameSteps: [
        "Host: bzfs ships with the game and the launcher starts it for you.",
        "Friends: Click Join Game in the launcher.",
      ],
    },
    notes:
      "bzfs dedicated server, installed on the VPS by install.sh. The client can also start bzfs itself, which is why self-hosting is offered.",
  },

  /*
   * Teeworlds: the agent has always known how to spawn it.
   *
   * recipes.js writes a full config file for Teeworlds — name, map, gametype,
   * client cap, score and time limits — and settings.ts declares all six. None
   * of it was reachable, because the slug was absent from HOSTABLE_GAMES and
   * had no adapter row, so Connect treated it as `official` and never asked for
   * a room. This declares what the agent could already do.
   *
   * The VPS needs `teeworlds-server` installed before a room will actually
   * spawn; install.sh now asks for it, so the box needs that script re-run.
   */
  /*
   * Hypersomnia ships a separate headless binary — `Hypersomnia-Headless.AppImage`,
   * under 30 MB — which is why PlayBound can host it rather than leaning on a
   * player's router. The desktop client is not that binary: the same executable
   * serves both roles only via `--dedicated-server`, and the headless AppImage is
   * Linux-only, which suits the VPS and rules out a Windows host process.
   *
   * `selfHost.verified` stays false. The client has no Host button — hosting
   * means running the server binary with `--dedicated-server --server-port`, and
   * nobody has done that from a player machine and had someone else join. Per
   * the comment on SelfHostConfig, that flag is set after a real host-and-join,
   * not inferred from the CLI having a flag for it.
   */
  hypersomnia: {
    gameSlug: "hypersomnia",
    title: "Hypersomnia",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "udp",
    host: {
      port: 8412,
      protocol: "udp",
      binaryHint: "Hypersomnia-Headless.AppImage",
      argsTemplate: ["--dedicated-server", "--server-port", "{port}"],
      configFile: "conf.d/playbound.json",
      configKeys: ["server.server_name", "server_start.slots", "server.arena"],
    },
    client: {
      // Verified against src/cmd_line_params.h: `--connect` takes one
      // host:port argument.
      launchArguments: ["--connect", "{host}:{port}"],
    },
    notes:
      "Headless AppImage dedicated server on the VPS, 16 slots by default. Clients join with --connect host:port. Custom arenas download automatically over HTTPS on connect, so a party can play a map nobody has installed.",
  },

  teeworlds: {
    gameSlug: "teeworlds",
    title: "Teeworlds",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "udp",
    selfHost: {
      port: 8303,
      protocol: "udp",
      verified: true,
    },
    host: {
      port: 8303,
      protocol: "udp",
      binaryHint: "teeworlds_srv",
      argsTemplate: ['"sv_port {port}"', '"sv_name {name}"'],
    },
    client: {
      // The client takes console commands as argv; "connect" is one of them.
      launchArguments: ['"connect {host}:{port}"'],
    },
    notes:
      "Dedicated teeworlds_srv on the VPS or local PC. In-game listen server and dedicated hosting verified. Client joins with a quoted connect command.",
  },

  "star-wars-jedi-knight-ii": {
    gameSlug:"star-wars-jedi-knight-ii", title:"Jedi Outcast / JK2MV", tier:"tier1_improved",
    adapterType:"managed-server", protocol:"quake",
    host:{port:28070,protocol:"udp",binaryHint:"jk2mvded",argsTemplate:["+set","dedicated","1","+set","net_port","{port}","+map","ffa_bespin"]},
    client:{
      launchArguments:["+connect","{host}:{port}"],
      inGameSteps:[
        "Launch Jedi Outcast multiplayer 1.04 or JK2MV and join the party’s server.",
        "If you land in the menu, open the console and enter connect followed by the server address and port. Choose a team when you join.",
      ],
    },
    notes:"Requires Jedi Outcast multiplayer 1.04 or JK2MV. Story campaigns are single-player only.",
  },
  openarena: {
    gameSlug: "openarena",
    title: "OpenArena",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "quake",
    host: {
      port: 27960,
      protocol: "udp",
      binaryHint: "openarena-server",
      argsTemplate: ["+set", "dedicated", "1", "+set", "net_port", "{port}"],
    },
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    selfHost: {
      port: 27960,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "Host: Multiplayer → Create Server → Fight",
        "Friends: Click 'Join Game' in Launcher (or in-game: press ~ and type \\connect <host_ip>:27960)",
      ],
    },
    virtualLan: {
      inGameSteps: [
        "Host: Multiplayer → Create Server → Fight",
        "Friends: Click 'Join Game' in Launcher or in-game: Multiplayer → Specify → Host IP : 27960",
      ],
    },
    notes: "Quake III dedicated server with +connect CLI argument and Virtual LAN auto-connect.",
  },

  "red-eclipse": {
    gameSlug: "red-eclipse",
    title: "Red Eclipse",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "enet",
    client: {
      /*
       * Not "+connect host port" — Red Eclipse does not take one.
       *
       * main.cpp parses a single protocol-prefixed URL argument built from
       * VERSION_UNAME, so the join is literally "redeclipse://host:port".
       * An omitted port falls back to SERVER_PORT rather than failing, and a
       * password can ride in front as "password@host".
       */
      launchArguments: ["redeclipse://{host}:{port}"],
    },
    selfHost: {
      // SERVER_PORT in src/engine/version.h. The engine also binds
      // serverport+1 (28802) for info/ping, so both need opening to be listed.
      port: 28801,
      protocol: "udp",
      verified: false,
      inGameSteps: [
        "Host: Multiplayer → Host Game",
        "Friends: Click Join Game in the launcher",
      ],
    },
    notes:
      "Cube 2 / Tesseract lineage with its own master list and dedicated server. Peer-hosted for now — no Red Eclipse dedicated server on the PlayBound VPS yet.",
  },

  xonotic: {
    gameSlug: "xonotic",
    title: "Xonotic",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "quake",
    host: {
      port: 26000,
      protocol: "udp",
      binaryHint: "xonotic-linux64-dedicated",
      argsTemplate: ["+port", "{port}"],
    },
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    notes: "DarkPlaces dedicated server with +connect CLI argument.",
  },

  unvanquished: {
    gameSlug: "unvanquished",
    title: "Unvanquished",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "quake",
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    notes: "Daemon engine +connect. VPS tree is updater-based; not auto-installed yet.",
  },

  luanti: {
    gameSlug: "luanti",
    title: "Luanti",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "custom",
    host: {
      port: 30000,
      protocol: "udp",
      binaryHint: "luantiserver",
      argsTemplate: ["--port", "{port}"],
    },
    client: {
      launchArguments: ["--go", "--address", "{host}", "--port", "{port}"],
    },
    notes: "Minetest server engine with --go direct connect arguments.",
  },

  freedoom: {
    gameSlug: "freedoom",
    title: "Freedoom",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "doom",
    host: {
      port: 10666,
      protocol: "udp",
      binaryHint: "odasrv",
    },
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    virtualLan: {
      inGameSteps: [
        "Host: Multiplayer → Host Network Game (Zandronum)",
        "Friends: Multiplayer → Join Network Game (or +connect directly)",
      ],
    },
    selfHost: {
      port: 10666,
      protocol: "udp",
      verified: true,
      inGameSteps: ["Multiplayer", "Host Network Game"],
    },
    notes: "Freedoom + Zandronum / Odamex client/server party connect supporting up to 64 players with full gamepad support.",
  },

  freeciv: {
    gameSlug: "freeciv",
    title: "Freeciv",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "tcp",
    host: {
      port: 5556,
      protocol: "tcp",
      binaryHint: "freeciv-server",
      argsTemplate: ["-p", "{port}"],
    },
    client: {
      launchArguments: ["--autoconnect", "--server", "{host}", "--port", "{port}"],
      inGameSteps: [
        "Join the selected Freeciv server. If the menu opens, choose Connect to Network Game and enter the address and port from the party.",
        "Use a different player name for each person. Check that everyone has a nation before starting a new match.",
      ],
    },
    selfHost: {
      port: 5556,
      protocol: "tcp",
      verified: true,
      inGameSteps: [
        "Host: Start Network Game / Start New Game (starts server on port 5556)",
        "Friends: Connect to Network Game → Enter Host's IP address and Port 5556",
      ],
    },
    virtualLan: {
      inGameSteps: [
        "Host: Start Network Game / Start New Game",
        "Friends: Connect to Network Game → Enter Host's Virtual LAN IP and Port 5556",
      ],
    },
    notes: "Freeciv dedicated or self-hosted server on port 5556.",
  },

  supertuxkart: {
    gameSlug: "supertuxkart",
    title: "SuperTuxKart",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "enet",
    client: {
      launchArguments: ["--connect-now={host}:{port}"],
    },
    selfHost: {
      port: 2759,
      protocol: "both",
      verified: true,
      inGameSteps: [
        "Host: Online → Create Server (LAN / Networking)",
        "Friends: Launch game to auto-connect, or Online → Join Server",
      ],
    },
    notes: "SuperTuxKart online multiplayer with automated dedicated servers and direct LAN/WAN connect on port 2759.",
  },

  "0ad": {
    gameSlug: "0ad",
    title: "0 A.D.",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "udp",
    host: {
      port: 20595,
      protocol: "udp",
      binaryHint: "pyrogenesis",
      argsTemplate: [
        "-autostart-headless",
        "-autostart-headless-autociv",
        "-autostart-nonrandom=1",
        "--port={port}",
      ],
    },
    client: {
      launchArguments: ["-autostart-client={host}", "-autostart-port={port}"],
    },
    notes: "Pyrogenesis headless host with -autostart CLI connection.",
  },

  flightgear: {
    gameSlug: "flightgear",
    title: "FlightGear",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    client: {
      launchArguments: ["--multiplay=out,10,{host},{port}"],
    },
    notes: "FGMS relays aircraft positions. Pilots choose callsigns and a common starting location.",
  },

  /*
   * Was `managed-server` while its own note said there is no dedicated server
   * to manage, and it is not in HOSTABLE_GAMES — so it resolved to no host
   * modes at all and had no PlayBound multiplayer despite being an eight-player
   * game. RetroArch netplay is peer-hosted by nature: one player hosts and the
   * rest connect, which is `direct-ip`.
   *
   * The launch flags were also wrong for the edition that actually ships. The
   * live edition is the RetroArch one, where `-c` means --config, not connect;
   * pointing it at a hostname would have been read as a config path. RetroArch
   * uses -C to connect and -H to host.
   */
  mrboom: {
    gameSlug: "mrboom",
    title: "Mr. Boom",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["-C", "{host}"],
      inGameSteps: ["Wait for the netplay session to sync, then pick a slot."],
    },
    selfHost: {
      // RetroArch netplay's default TCP port, and the one its own UPnP attempt
      // asks for. https://docs.libretro.com/guides/netplay-faq/
      port: 55435,
      protocol: "tcp",
      verified: true,
      inGameSteps: ["Netplay -> Host", "Start hosting"],
    },
    notes:
      "RetroArch netplay, peer-hosted. No dedicated server exists to run on the VPS, so this is self-host only.",
  },

  /*
   * ROM-based games via RetroArch netplay — same mechanism as Mr. Boom.
   *
   * The player owns a ROM (typically purchased from GOG, which delivers a
   * DRM-free ROM file). PlayBound provisions RetroArch and the correct
   * libretro core, then uses netplay to sync inputs over the party's shared
   * Connect overlay. No dedicated server; the host is a player.
   *
   * Adding one: copy this block, update slug/title/notes, add the core to
   * SLUG_CORE_OVERRIDES in ManagedRetroArch.js (if the ROM extension is
   * ambiguous), and register in retroArchNetplay.js. See
   * docs/retroarch-netplay-games.md for the full walkthrough.
   */
  "baseball-stars": {
    gameSlug: "baseball-stars",
    title: "Baseball Stars",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["-C", "{host}"],
      inGameSteps: ["Wait for the netplay session to sync, then start a game."],
    },
    selfHost: {
      port: 55435,
      protocol: "tcp",
      verified: true,
      inGameSteps: ["Netplay -> Host", "Start hosting"],
    },
    notes:
      "RetroArch netplay, peer-hosted. Neo Geo Baseball Stars via FBNeo core. GOG supplies the ROM.",
  },
  "baseball-stars-2": {
    gameSlug: "baseball-stars-2",
    title: "Baseball Stars 2",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["-C", "{host}"],
      inGameSteps: ["Wait for the netplay session to sync, then start a game."],
    },
    selfHost: {
      port: 55435,
      protocol: "tcp",
      verified: true,
      inGameSteps: ["Netplay -> Host", "Start hosting"],
    },
    notes:
      "RetroArch netplay, peer-hosted. Neo Geo Baseball Stars 2 via FBNeo core. GOG supplies the ROM.",
  },
  "super-sidekicks": {
    gameSlug: "super-sidekicks",
    title: "Super Sidekicks",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["-C", "{host}"],
      inGameSteps: ["Wait for the netplay session to sync, then start a game."],
    },
    selfHost: {
      port: 55435,
      protocol: "tcp",
      verified: true,
      inGameSteps: ["Netplay -> Host", "Start hosting"],
    },
    notes:
      "RetroArch netplay, peer-hosted. Neo Geo Super Sidekicks via FBNeo core. GOG supplies the ROM.",
  },
  "soccer-brawl": {
    gameSlug: "soccer-brawl",
    title: "Soccer Brawl",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["-C", "{host}"],
      inGameSteps: ["Wait for the netplay session to sync, then start a game."],
    },
    selfHost: {
      port: 55435,
      protocol: "tcp",
      verified: true,
      inGameSteps: ["Netplay -> Host", "Start hosting"],
    },
    notes:
      "RetroArch netplay, peer-hosted. Neo Geo Soccer Brawl via FBNeo core. GOG supplies the ROM.",
  },

  /*
   * Couch co-op shared over RetroArch netplay, which is what netplay is for —
   * it syncs input for a game that only ever knew about players on one
   * machine. Same peer-hosted shape and same port as Mr. Boom.
   *
   * Worth knowing the limitation: this is netplay's least forgiving case, so
   * a loose connection shows up as input lag on a shared screen rather than
   * as one player desyncing.
   */
  "opentyrian-2000": {
    gameSlug: "opentyrian-2000",
    title: "OpenTyrian 2000",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: {
      launchArguments: ["--net={host}:{port}", "--net-player-number=2"],
    },
    selfHost: {
      port: 1333,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "Host launches in Player 1 network mode",
        "Friend connects automatically as Player 2 over Virtual LAN",
        "Local / Couch: Main Menu → Two Player Arcade Mode",
      ],
    },
    virtualLan: {
      inGameSteps: [
        "Host: Click Join Game to launch as Player 1",
        "Friends: Click Join Game to connect as Player 2",
        "Local / Couch: Main Menu → Two Player Arcade Mode (Controller / Phone Controller)",
      ],
    },
    notes: "OpenTyrian SDL2 native network multiplayer on UDP port 1333 + 2-player local arcade mode.",
  },

  srb2: {
    gameSlug: "srb2",
    title: "Sonic Robo Blast 2",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    selfHost: {
      port: 5029,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "Match SRB2 versions and add-ons. The host chooses Multiplayer, then Host Network Game. Choose Unlisted for a private gathering.",
        "Join through PlayBound. If the game asks for a destination, use the host’s PlayBound Connect address and port in Multiplayer.",
      ],
    },
    virtualLan: {
      inGameSteps: [
        "Host: Multiplayer → Host Network Game (Co-op, Match, Race, or CTF)",
        "Friends: Multiplayer → Join Network Game (or +connect directly)",
      ],
    },
    notes: "Sonic Robo Blast 2 3D Doom engine network multiplayer on UDP port 5029.",
  },

  jfsw: {
    gameSlug: "jfsw",
    title: "Shadow Warrior (JFSW)",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: {
      launchArguments: ["-net", "{host}:{port}"],
    },
    selfHost: {
      port: 1997,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "Host: WangBang Multiplayer → Host Net Game",
        "Friends: Join Net Game (or launch with -net {host}:{port})",
      ],
    },
    virtualLan: {
      inGameSteps: [
        "Host: WangBang Multiplayer → Host Net Game",
        "Friends: Join Net Game via Virtual LAN",
      ],
    },
    notes: "Build engine WangBang deathmatch and co-op multiplayer over Virtual LAN.",
  },

  yorg: {
    gameSlug: "yorg",
    title: "YORG",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    virtualLan: {
      inGameSteps: [
        "Local / Couch: Main Menu → Split-Screen",
        "Plug in 2–4 Gamepads or use Phone Controllers",
      ],
    },
    selfHost: {
      port: 5555,
      protocol: "both",
      verified: true,
      inGameSteps: ["Start YORG", "Select Split-Screen Mode"],
    },
    notes: "3D combat racing with local split-screen multiplayer.",
  },

  torcs: {
    gameSlug: "torcs",
    title: "TORCS",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    virtualLan: {
      inGameSteps: [
        "Local / Couch: Race → Split-Screen Race",
        "Configure Player 1 and Player 2 Controls",
      ],
    },
    selfHost: {
      port: 28012,
      protocol: "both",
      verified: true,
      inGameSteps: ["Start TORCS", "Select Split-Screen Race"],
    },
    notes: "Open racing car simulator with local split-screen racing.",
  },

  "stunt-rally": {
    gameSlug: "stunt-rally",
    title: "Stunt Rally",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    virtualLan: {
      inGameSteps: [
        "Local / Couch: Single Race / Championship → Split-Screen (2–4 Players)",
        "Configure gamepads for each player",
      ],
    },
    selfHost: {
      port: 27500,
      protocol: "both",
      verified: true,
      inGameSteps: ["Start Stunt Rally", "Select Split-Screen Mode"],
    },
    notes: "3D stunt & rally racing with 2–4 player split-screen multiplayer.",
  },

  starcraft: {
    gameSlug: "starcraft",
    title: "StarCraft",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      inGameJoinPrompt: true,
    },
    notes: "Direct peer-to-peer / LAN or Battle.net multiplayer.",
  },

  "deus-ex-goty-edition": {
    gameSlug: "deus-ex-goty-edition",
    title: "Deus Ex: HX Co-op",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    host: {
      port: 7790,
      protocol: "udp",
      binaryHint: "HCC.exe",
      argsTemplate: ["server", "01_NYC_UNATCOIsland"],
    },
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Install and launch the PlayBound HX Co-op Edition on every PC",
        "Leader: choose My computer (PlayBound starts HX's dedicated server with HCC.exe) or PlayBound server (a dedicated HX room on our VPS). To host and play in one process instead, use HX → Net Game → Host Game → Listen Server",
        "Friends: HX → Net Game → enter the address and port shown in the PlayBound party → Connect",
      ],
    },
    virtualLan: {
      inGameSteps: [
        "All players must use the same HX build",
        "Leader hosts an HX dedicated or listen server; friends connect to the leader's PlayBound network IP",
      ],
    },
    notes: "HX adds campaign co-op to Deus Ex GOTY. PlayBound can start the HCC.exe dedicated server on the party leader's Windows PC, or run it on a PlayBound VPS under Wine (UDP 7790 gameplay, 7791–7792 query/uplink); HX also supports an in-game listen server. Connect supplies reachability without router forwarding for the local-PC path.",
  },

  // DOS release. https://www.dosbox.com/wiki/Connectivity
  "syndicate-wars": {
    gameSlug: "syndicate-wars",
    title: "Syndicate Wars",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: false,
      inGameSteps: [
        "Use the same DOS release. In each DOSBox configuration set ipx=true under [ipx]. Restart DOSBox and run the network command before the game starts.",
        "Host runs IPXNET STARTSERVER 22133 at the DOSBox prompt and shares their NetBird IPv4 address in the party.",
        "Guests run IPXNET CONNECT <host-ip> 22133 with that address. Check IPXNET STATUS, then launch Syndicate Wars on each PC and join the same IPX network game."
      ],
    },
    notes: "Manual IPX over UDP with DOSBox. Connect supplies the private route. No automatic edits to the GOG configuration.",
  },

  "dungeon-keeper-gold": {
    gameSlug: "dungeon-keeper-gold",
    title: "Dungeon Keeper Gold",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      inGameJoinPrompt: true,
    },
    notes: "LAN / IPX direct connect session.",
  },

  "heroes-of-might-and-magic-3-complete": {
    gameSlug: "heroes-of-might-and-magic-3-complete",
    title: "Heroes of Might and Magic III: Complete",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Open HD_Launcher and choose HD+ Online Lobby for public community rooms",
        "For a private Connect party, the leader creates a TCP/IP/LAN game and everyone else joins it from the multiplayer menu",
      ],
    },
    notes: "HD+ supplies the maintained public lobby; PlayBound Connect supplies a private shared LAN when the party wants to host its own game.",
  },

  "ground-control-anthology": {
    gameSlug: "ground-control-anthology",
    title: "Ground Control Anthology",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Leader: Multiplayer → Local Area Network → Create Game",
        "Everyone else: Multiplayer → Local Area Network, refresh the list, then join the leader",
      ],
    },
    notes: "The defunct WON.net path is not used. PlayBound Connect carries the game's surviving eight-player LAN mode over the party overlay.",
  },

  "ground-control-2-operation-exodus": {
    gameSlug: "ground-control-2-operation-exodus",
    title: "Ground Control 2: Operation Exodus",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Use Online for GC2 Essentials' OpenSpy community rooms",
        "For a private Connect party, the leader hosts from Local Area Network and everyone else joins from the LAN list",
      ],
    },
    notes: "GC2 Essentials restores public online play through OpenSpy; PlayBound Connect remains the private LAN fallback for competitive and three-player co-op sessions.",
  },

  "stronghold-crusader-hd": {
    gameSlug: "stronghold-crusader-hd",
    title: "Stronghold Crusader HD",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Make sure every player is using the same base game or UCP3 preset",
        "Leader: Multiplayer → Host and create the skirmish",
        "Everyone else: Multiplayer → Local Network and join the leader",
      ],
    },
    notes: "PlayBound Connect replaces the third-party matchmaking dependency for private parties while preserving the game's own eight-player simulation.",
  },

  "s-t-a-l-k-e-r-shadow-of-chernobyl": {
    gameSlug: "s-t-a-l-k-e-r-shadow-of-chernobyl",
    title: "S.T.A.L.K.E.R.: Shadow of Chornobyl",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: ["Leader: Multiplayer → Local Network → Create", "Everyone else: open Local Network and join the leader's server"],
    },
    notes: "The commercial master retains competitive multiplayer; Lost Alpha and True Stalker remain correctly single-player editions.",
  },

  "s-t-a-l-k-e-r-call-of-pripyat": {
    gameSlug: "s-t-a-l-k-e-r-call-of-pripyat",
    title: "S.T.A.L.K.E.R.: Call of Pripyat",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: ["Leader: Multiplayer → Local Network → Create", "Everyone else: open Local Network and join the leader's server"],
    },
    notes: "Multiplayer belongs to the original Call of Pripyat master. Anomaly and GAMMA are single-player (GAMMA is an Anomaly edition) and do not inherit this adapter at launch.",
  },

  "dune-legacy": {
    gameSlug: "dune-legacy",
    title: "Dune Legacy",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "tcp",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: ["Multiplayer", "Internet Game", "Enter the host address and port 28747"],
    },
    notes:
      "Player-hosted Internet games on the configured ServerPort (28747 by default). " +
      "The client has no headless server or command-line join, so Connect supplies reachability and an in-game address.",
  },

  freelancer: {
    gameSlug: "freelancer",
    title: "Freelancer",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Match the server's mods. For stock Freelancer, start Freelancer.exe with -s followed immediately by the server address and port, for example -s192.168.1.10:2302.",
        "Open Multiplayer and select the named server. Saved pilots belong to that server.",
      ],
    },
    selfHost: {
      port: 2302,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "Host: start FLServer.exe /p2302 in the EXE folder. Choose a server name and leave FLServer running while you launch Freelancer separately.",
        "Friends: use the host's party address in the Direct IP tool or start Freelancer.exe with -sADDRESS:2302. Select the named server in Multiplayer. Rejoin it to keep your pilot.",
      ],
    },
    notes: "Classic space combat & trading multiplayer. Supports LAN and Direct-IP connection (UDP 2302).",
  },

  "star-wars-galactic-battlegrounds-saga": {
    gameSlug: "star-wars-galactic-battlegrounds-saga",
    title: "Star Wars: Galactic Battlegrounds Saga",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Multiplayer → Internet TCP/IP Connection For DirectPlay",
        "Enter the leader's virtual LAN IP and join the game",
      ],
    },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Leader: Multiplayer → Internet TCP/IP Connection For DirectPlay → Create Game",
        "Everyone else: Multiplayer → Internet TCP/IP Connection For DirectPlay, enter the leader's virtual IP, and click Show Games",
      ],
    },
    selfHost: {
      port: 2300,
      protocol: "both",
      verified: true,
      inGameSteps: [
        "Host: Multiplayer → Internet TCP/IP Connection For DirectPlay → Create",
        "Friends: Enter host IP and join",
      ],
    },
    notes:
      "Genie Engine RTS multiplayer. Expanding Fronts provides modern widescreen and stability; PlayBound Connect carries private LAN/DirectPlay sessions over the party overlay.",
  },

  // ─── TIER 2: Automated Server Infrastructure ─────────────────────────────
  bombsquad: {
    gameSlug: "bombsquad",
    title: "BombSquad",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "udp",
    host: { port: 43210, protocol: "udp", binaryHint: "bombsquad_server" },
    // No CLI join — party Join copies host:port and shows Gather → Manual steps.
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: false,
      inGameSteps: [
        "Leader: open Play → Gather and host a private party",
        "Everyone else: open Gather and connect to the copied private address",
      ],
    },
    notes:
      "Official Ballistica headless server; clients enter the private host and port in-game (Gather → Manual). Ballistica's public party list is in-client only — there is no official complete HTTP master for PlayBound's server browser, so we do not invent player counts.",
  },

  wolfenstein: {
    gameSlug: "wolfenstein",
    title: "Wolfenstein 3D via ECWolf",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    /*
     * No binaryHint, because there is no dedicated server to name.
     *
     * ECWolf's host is a player: one node runs the ordinary game with
     * `--host <nodes>` and becomes the arbiter, and everyone else runs
     * `--join <that machine>`. Naming ecwolf here read as "a server binary
     * exists", which is what invited the self-host path to try to start one.
     * The port stays, because that is what the overlay has to carry.
     */
    host: { port: 5029, protocol: "udp" },
    client: {
      launchArguments: ["--join", "{host}"],
      /*
       * The game does not start itself once everyone is connected. Per the
       * project's multiplayer guide, all nodes then choose New Game from the
       * main menu and the arbiter picks the parameters — so a player who has
       * been joined correctly still sees a title screen, and without this
       * reads that as a failed join.
       */
      inGameSteps: [
        "Wait until every player's ECWolf is at the main menu",
        "Everyone: choose New Game — the host picks the difficulty and level",
      ],
    },
    virtualLan: {
      requiresBroadcast: false,
      inGameSteps: [
        "The host launches first: their ECWolf waits for the rest of the party",
        "Everyone else joins, then all players choose New Game from the main menu",
      ],
    },
    notes:
      "ECWolf lock-step peer play over the private overlay; up to 11 nodes and no dedicated server — " +
      "the host is a player, started with --host <nodes>, and joiners use --join <host>. " +
      "Every node must run the same ECWolf build with identical game data loaded in the same order, " +
      "so an add-on installed on one machine and not another breaks the session: that includes the " +
      "Wolfenstein Sprite Fix and Rotation Project (forum.drdteam.org/viewtopic.php?f=192&t=6432), " +
      "which is a per-player add-on and must be all of the party or none of it.",
  },

  "space-station-14": {
    gameSlug: "space-station-14",
    title: "Space Station 14",
    tier: "tier2_automated_server",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["--connect-address", "ss14://{host}:{port}"],
    },
    notes: "Community server orchestration with ss14:// connect URI.",
  },

  veloren: {
    gameSlug: "veloren",
    title: "Veloren",
    tier: "tier2_automated_server",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["--connect", "{host}:{port}"],
      inGameSteps: [
        "Check the server on the login screen. If needed, enter the party’s address and port, then sign in.",
        "Choose a character on that server. Share your character names and meet at the same town or campfire.",
      ],
    },
    notes: "Rust voxel RPG server connect.",
  },

  /* The live catalog folds OpenMOHAA into this game as its default edition. */
  "medal-of-honor-allied-assault": {
    gameSlug: "medal-of-honor-allied-assault",
    title: "Medal of Honor: Allied Assault",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "quake",
    host: {
      port: 12203,
      protocol: "udp",
      binaryHint: "omohaaded",
      argsTemplate: ["+set", "net_port", "{port}"],
    },
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    notes:
      "OpenMOHAA dedicated server using the owner's MOHAA assets on the PlayBound VPS; clients join with +connect.",
  },

  "wolfenstein-enemy-territory": {
    gameSlug: "wolfenstein-enemy-territory",
    title: "Wolfenstein: Enemy Territory",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "quake",
    host: {
      port: 27950,
      protocol: "udp",
      binaryHint: "etlded",
      argsTemplate: [
        "+set",
        "dedicated",
        "2",
        "+set",
        "net_port",
        "{port}",
        "+set",
        "sv_hostname",
        "{name}",
      ],
    },
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    notes: "ET: Legacy dedicated (etlded) on PlayBound Connect; clients +connect.",
  },

  "team-fortress-2": {
    gameSlug: "team-fortress-2",
    title: "Team Fortress 2",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "udp",
    host: {
      port: 27015,
      protocol: "udp",
      binaryHint: "srcds_run",
    },
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    notes: "Source engine dedicated server with +connect CLI argument.",
  },

  /*
   * GoldenEye: Source had no adapter at all, so it resolved to the `official`
   * fallback — no PlayBound multiplayer of any kind — even though its catalog
   * entry lists "server" as a launch method and it never appeared on the admin
   * game-servers page. It is a Half-Life 2 sourcemod, so it joins the same way
   * every other Source title here does, and its client can run a listen server
   * rather than needing srcds on the VPS.
   */
  "goldeneye-source": {
    gameSlug: "goldeneye-source",
    title: "GoldenEye: Source",
    tier: "tier2_automated_server",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
      inGameSteps: ["Pick a character and team when the map loads."],
    },
    selfHost: {
      // Source engine default. Only consulted for public lobbies; party
      // members reach the host over the overlay.
      port: 27015,
      protocol: "udp",
      verified: true,
      inGameSteps: ["Create Server", "Pick a map and start"],
    },
    notes:
      "Source sourcemod on Source SDK Base 2007 (Steam app 218). Client-hosted listen servers are supported; the VPS dedicated recipe requires Wine and remains a draft until its server files and client joins are verified. PlayBound launches via steam -applaunch 218.",
  },

  "alien-swarm": {
    gameSlug: "alien-swarm",
    title: "Alien Swarm",
    tier: "tier2_automated_server",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
      inGameSteps: ["Choose a marine class and loadout when the briefing starts."],
    },
    selfHost: {
      port: 27015,
      protocol: "udp",
      verified: true,
      inGameSteps: ["Create Game", "Select a campaign mission and launch lobby"],
    },
    notes:
      "Valve Source engine co-op tactical shooter. Direct IP join via +connect; client-hosted listen server on port 27015.",
  },

  "alien-swarm-reactive-drop": {
    gameSlug: "alien-swarm-reactive-drop",
    title: "Alien Swarm: Reactive Drop",
    tier: "tier2_automated_server",
    adapterType: "direct-ip",
    protocol: "custom",
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
      inGameSteps: ["Choose a marine class and loadout when the briefing starts."],
    },
    selfHost: {
      port: 27015,
      protocol: "udp",
      verified: true,
      inGameSteps: ["Create Game", "Select campaign mission or workshop map and launch lobby"],
    },
    notes:
      "Community continuation on Source engine with official full controller support and active Steam/LAN multiplayer.",
  },

  // ─── TIER 3: Official / Proprietary (Party Orchestration Only) ───────────
  "marvel-snap": {
    gameSlug: "marvel-snap",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Update both games. Open Game Modes, then Friendly Battle. One player creates the match and shares the code in party chat.",
      "The other player joins with that code. Check your deck before the first round.",
    ] },
    title: "MARVEL SNAP",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Hosted matchmaking / battle mode. PlayBound provides party launch & presence.",
  },

  "gamebuddies-io": {
    gameSlug: "gamebuddies-io",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Choose a game. One person creates the room and posts its invite link or code in party chat.",
      "Everyone else joins that room. If you only see your own name, reopen the host’s invite instead of creating another room.",
    ] },
    title: "GameBuddies.io",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Hosted party web platform. PlayBound coordinates party lobby launch.",
  },

  "wild-rift": {
    gameSlug: "wild-rift",
    client: { inGameJoinPrompt: true, inGameSteps: ["Add each other as friends on the same regional server.", "Invite everyone to your party before starting the queue."] },
    title: "League of Legends: Wild Rift",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Riot servers only. PlayBound provides party & presence.",
  },

  "the-finals": {
    gameSlug: "the-finals",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Open Social and add your teammates by Embark ID. Turn on crossplay if you’re on different platforms.",
      "One player invites the others. Check everyone is in the squad before the leader queues.",
    ] },
    title: "THE FINALS",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official cloud servers only. PlayBound provides party & presence.",
  },

  "path-of-exile": {
    gameSlug: "path-of-exile",
    title: "Path of Exile",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Choose characters in the same league that can join a party. Solo Self-Found characters cannot group up.",
        "Press S to open Social. Invite your friends by character name and travel to the same area. Check that you can see each other before moving on.",
      ],
    },
    notes: "Official cloud instances only. PlayBound provides party & presence.",
  },

  "once-human": {
    gameSlug: "once-human",
    title: "Once Human",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Choose the same scenario and server. Find each other by UID in Friends and send a team invite.",
        "On the same team but still apart? Compare world numbers. Use a teleportation tower to switch to the same world, then meet at the tower.",
      ],
    },
    notes: "Official game servers only. PlayBound provides party & presence.",
  },

  palia: {
    gameSlug: "palia",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Add each other by character name in the Social panel and join a party.",
      "If you cannot see a friend, use Server Sync beside their name. Check that you are both on the same map.",
    ] },
    title: "Palia",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official cloud servers only. PlayBound provides party & presence.",
  },

  /*
   * FFXI is one persistent world per server, so there is no lobby and nothing
   * for PlayBound to host or template — a party gets voice, presence and a
   * synchronised launch, and the players group up in-game with /invite.
   *
   */
  "final-fantasy-xi": {
    gameSlug: "final-fantasy-xi",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Launch HorizonXI and share your character names. Pick a meeting place that everyone can reach from their starting city.",
      "Use /pcmd add followed by the character name. Each player accepts the party invitation before the group heads out.",
    ] },
    title: "Final Fantasy XI (HorizonXI)",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes:
      "One persistent world on HorizonXI — no lobby to host. PlayBound provides party launch and presence; players group in-game. Horizon is single-box (one account per IP), so a party of housemates needs an IP exception from its Discord.",
  },

  "rollercoaster-tycoon": {
    gameSlug: "rollercoaster-tycoon",
    title: "OpenRCT2",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "tcp",
    client: {
      launchArguments: ["join", "{host}", "--port", "{port}"],
      inGameSteps: ["Open Multiplayer in OpenRCT2.", "Add the park server address and join with the same game version as your friends."],
    },
    selfHost: { port: 11753, protocol: "tcp", verified: false,
      inGameSteps: ["Select Multiplayer, then Start Server.", "Choose a park and share the server address with your party."] },
    notes: "Requires the OpenRCT2 edition. The original single-player executable cannot join a park.",
  },
  "battlefield-1943": {
    gameSlug: "battlefield-1943",
    title: "Battlefield 1943 Reborn",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    client: { inGameJoinPrompt: true, inGameSteps: ["Launch Reborn with your Xbox 360 files imported.", "Open Direct Connect and enter the server address and UDP port from PlayBound."] },
    notes: "Requires the Reborn edition. Official console servers are closed.",
  },
  "quake-ii-enhanced": {
    gameSlug: "quake-ii-enhanced",
    title: "Quake II Enhanced",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps: ["Host: create an Enhanced multiplayer lobby", "Friends: join from the game's multiplayer menu using the host's invite code"] },
    notes:
      "The stock Enhanced client uses Nightdive's multiplayer lobbies and the 2023 protocol. PlayBound coordinates the party and launch; it cannot host a compatible dedicated room.",
  },

  "next-gen-chess": {
    gameSlug: "next-gen-chess",
    title: "Next-Gen Chess",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Hosted matchmaking. PlayBound provides party coordination.",
  },

  everquest: {
    gameSlug: "everquest",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Check the server first. Live EverQuest, Project 1999 and Project Quarm have separate characters. Everyone needs the same service and server.",
      "Meet in the same zone. The leader can target a player and choose Invite. Accept the invitation and check the group window.",
    ] },
    title: "EverQuest",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "The selected official or community edition owns login, server selection and character presence.",
  },

  "star-wars-galaxies": {
    gameSlug: "star-wars-galaxies",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Choose the same community server first. Legends, Restoration and Infinity each have their own launcher and characters.",
      "Share character names and a starport. Have the leader invite everyone to a group, then accept with /join.",
    ] },
    title: "Star Wars Galaxies: An Empire Divided",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Community shard launchers own authentication and server selection; PlayBound provides party launch and presence.",
  },

  "asherons-call": {
    gameSlug: "asherons-call",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Launch the same server edition. A character on Coldeve cannot meet one on Seedsow. Pick a town and meet by its lifestone.",
      "One player creates a fellowship. Select each nearby character and recruit them, then check the fellowship panel.",
    ] },
    title: "Asheron's Call",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "ThwargLauncher and the selected ACEmulator world own authentication and server selection.",
  },

  "albion-online": {
    gameSlug: "albion-online",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Pick the same regional server and share the name of a town and its exit. Characters on different servers can’t meet.",
        "Select a friend nearby, open their portrait menu and invite them to the party. Wait for their name to appear in the party list before leaving town.",
      ],
    },
    title: "Albion Online",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Sandbox Interactive cross-platform servers. PlayBound provides party launch, presence, and voice.",
  },

  "guild-wars-2": {
    gameSlug: "guild-wars-2",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Choose characters in the same region. Right-click a friend’s name and select Invite to Party. Travel to the same waypoint.",
        "If someone’s portrait is a silhouette, right-click a party member in the same zone and choose Join In. If that map is full, queue or meet in another copy.",
      ],
    },
    title: "Guild Wars 2",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official ArenaNet megaservers only. PlayBound coordinates party launch and presence; players group up in-game.",
  },

  "lord-of-the-rings-online": {
    gameSlug: "lord-of-the-rings-online",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Finish the introduction and select characters on the same world. Invite each other to a fellowship and pick a landmark in the leader’s zone.",
        "If you’re at the landmark but can’t see the leader, check the layer indicator and switch to the leader’s layer when available.",
      ],
    },
    title: "The Lord of the Rings Online",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Standing Stone Games servers. PlayBound provides party launch and presence; grouping is handled in-game.",
  },

  "dc-universe-online": {
    gameSlug: "dc-universe-online",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Select characters on the same server and faction. Use the Social menu to add each other by character name.",
      "Invite your friends to a group. Check that everyone is in the same phase before meeting in the open world.",
    ] },
    title: "DC Universe Online",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Daybreak Game Company servers. PlayBound provides party launch and presence.",
  },

  "world-of-sea-battle": {
    gameSlug: "world-of-sea-battle",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Agree on a port and a meeting point just outside it. Share captain names in party chat so you can recognize each other on the water.",
        "Form a squadron and check who has joined before setting sail. If a captain disconnects, check the roster again before moving on.",
      ],
    },
    title: "World of Sea Battle",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official MMO servers and launcher only. PlayBound provides party launch and presence.",
  },

  "old-school-runescape": {
    gameSlug: "old-school-runescape",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Share the world number and a landmark in party chat. Pick a world everyone can enter and avoid PvP worlds unless everyone agrees.",
      "Use the World Switcher to meet on that world. Check the Friends List if someone is still on a different world.",
    ] },
    title: "Old School RuneScape",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Jagex owns authentication and world selection; PlayBound provides party launch and presence.",
  },

  "star-wars-the-old-republic": {
    gameSlug: "star-wars-the-old-republic",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Choose characters on the same server and faction. Invite each other to a group, then meet outside the story entrance.",
        "For a same-class visit, enable Allow Access to Same-Class Story Areas in Preferences. Let the story owner enter first. Helpers may need their own turn for story credit.",
      ],
    },
    title: "Star Wars: The Old Republic",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Broadsword servers only. PlayBound provides party launch and presence.",
  },

  "metal-slug-awakening": {
    gameSlug: "metal-slug-awakening",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Compare servers and in-game names. Each player needs to unlock Joint Operation before joining a team.",
      "One player forms a team in Joint Operation and invites the others. Confirm the stage and roster before deploying.",
    ] },
    title: "Metal Slug: Awakening",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    /*
     * Not to be confused with metal-slug-remake below, which is the local
     * co-op fan project. This is HaoPlay's live-service title: matchmaking,
     * accounts and world state all sit on their servers, so there is nothing
     * for PlayBound to host or route. Party launch and presence is the whole
     * contribution, same as the other mobile live-service entries.
     */
    notes:
      "Official HaoPlay servers only; PlayBound provides party launch and presence. Ships on Windows, Android and iOS from the same account.",
  },

  "metal-slug-remake": {
    gameSlug: "metal-slug-remake",
    title: "Metal Slug: Community Remake",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    notes:
      "No network transport: its two-player multiplayer is local co-op. PlayBound Connect uses couch mode and remote controllers.",
  },

  "x-men-arcade-remake": {
    gameSlug: "x-men-arcade-remake",
    title: "X-Men Arcade Remake",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    notes:
      "No network transport: OpenBOR local 4P co-op (+ CPU partners). PlayBound Connect uses couch mode and remote controllers.",
  },

  "tmnt-rescue-palooza": {
    gameSlug: "tmnt-rescue-palooza",
    title: "Teenage Mutant Ninja Turtles: Rescue-Palooza!",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    notes:
      "No network transport: OpenBOR local 4P co-op. PlayBound Connect uses couch mode and remote controllers.",
  },

  "relic-hunters-zero-remix": {
    gameSlug: "relic-hunters-zero-remix",
    title: "Relic Hunters Zero: Remix",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    notes:
      "No network transport: local 2P couch co-op only. PlayBound Connect uses couch mode and remote controllers.",
  },

  "hindstrike": {
    gameSlug: "hindstrike",
    title: "Hind Strike",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    notes:
      "No network transport: local 2P couch co-op. PlayBound Connect uses couch mode and remote controllers.",
  },

  srb2kart: {
    gameSlug: "srb2kart",
    title: "SRB2Kart",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    selfHost: {
      port: 5029,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "Host: Multiplayer → Host Network Game (Race or Battle)",
        "Friends: Multiplayer → Join Network Game (or automatically connects via +connect)",
      ],
    },
    virtualLan: {
      inGameSteps: [
        "Host: Multiplayer → Host Network Game (Race or Battle)",
        "Friends: Multiplayer → Join Network Game (or +connect directly)",
      ],
    },
    notes: "SRB2Kart Doom-engine network multiplayer on UDP port 5029 (same family as SRB2).",
  },

  "lovers-in-a-dangerous-spacetime": {
    gameSlug: "lovers-in-a-dangerous-spacetime",
    title: "Lovers in a Dangerous Spacetime",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    notes:
      "No network transport: local 1–4P couch co-op on one ship. PlayBound Connect uses couch mode and remote controllers.",
  },

  "flatout-2": {
    gameSlug: "flatout-2",
    title: "FlatOut 2",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "udp",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Create a PlayBound Connect party first so everyone shares a LAN segment",
        "Leader: Multiplayer → create / host a LAN game",
        "Everyone else: Multiplayer → join the LAN session (refresh if needed)",
      ],
    },
    notes:
      "Official online servers are offline. PlayBound Connect carries surviving LAN multiplayer (up to 8) over the party overlay.",
  },

  /*
   * Sudden Strike 2 multiplayer is plain TCP/IP: players on the Steam Gold
   * forums describe joining a host by IP (2v2 over 192.168.x.x) and tunnelling
   * with Hamachi-style software when ports are not open. There is no official
   * server browser, so the party overlay stands in for that tunnel and the host
   * hands friends the PlayBound network address. Direct IP rather than
   * broadcast discovery, so requiresBroadcast stays off. No listen port is
   * published, hence no hostPort. Not yet hosted-and-joined by hand on the GOG
   * build; the in-game wording below follows the manual's multiplayer menu.
   */
  "sudden-strike-2-gold": {
    gameSlug: "sudden-strike-2-gold",
    title: "Sudden Strike 2 Gold",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "tcp",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: false,
      inGameSteps: [
        "Create a PlayBound Connect party first so everyone shares one network",
        "Host: Multiplayer, then create a game",
        "Everyone else: Multiplayer, then join by entering the host's PlayBound network address",
      ],
    },
    notes:
      "TCP/IP multiplayer with no live official servers. Connect carries it over the party overlay in place of the Hamachi-style tunnels players have used for years.",
  },

  /*
   * openSEEK has no network code (the network input source in the repo is a
   * stub), so there is nothing for virtual-lan to carry. Its two-player
   * split-screen co-op goes online through couch mode, the same shape as
   * hurrican below: the remote player arrives as pad two.
   */
  openseek: {
    gameSlug: "openseek",
    title: "openSEEK",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    notes:
      "No network transport: two-player split-screen co-op only. PlayBound Connect uses couch mode and remote controllers.",
  },

  "visual-pinball-x": {
    gameSlug: "visual-pinball-x",
    title: "Visual Pinball X",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    /*
     * No networking in VPX: up to four players take turns on one table, as on a
     * real machine. Couch mode carries it: the host runs the table and each
     * friend's input arrives as a virtual Xbox pad, which the launcher's VPX
     * controller profile maps to flippers, plunger, start and coin. Every pad
     * drives the same flippers, so whoever's turn it is simply plays.
     */
    notes:
      "Local hotseat only. PlayBound Connect uses couch mode: friends watch the host's table and take their turns on remote controllers.",
  },
  hurrican: {
    gameSlug: "hurrican",
    title: "Hurrican",
    tier: "tier1_improved",
    adapterType: "official",
    protocol: "official",
    /*
     * Same shape as metal-slug-remake, and for the same reason: the source
     * tree has no networking code at all, so there is nothing for virtual-lan
     * to carry — its two players share one screen. Connect earns its place
     * through couch mode instead, injecting the remote player as pad two.
     */
    notes:
      "No network transport: its two-player multiplayer is local co-op. PlayBound Connect uses couch mode and remote controllers.",
  },

  "cry-of-fear": {
    gameSlug: "cry-of-fear",
    title: "Cry of Fear",
    tier: "tier1_improved",
    /*
     * virtual-lan rather than direct-ip, despite GoldSrc offering a perfectly
     * good address to connect to.
     *
     * PlayBound's package launches through CryOfFear.exe, a renamed Goldberg
     * ColdClientLoader whose ColdClientLoader.ini pins the whole command line
     * ("ExeCommandLine=-game cryoffear -windowed"). Anything the launcher
     * appends never reaches cof.exe, so a +connect join cannot be handed over
     * the way keeperfx or openclonk take theirs. The overlay segment sidesteps
     * that entirely: the party shares a subnet and the game's own co-op lobby
     * finds the host, with no arguments to pass.
     */
    adapterType: "virtual-lan",
    protocol: "udp",
    client: {
      inGameJoinPrompt: true,
    },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Main menu → Co-op",
        "Leader: Create a game and pick the co-op campaign",
        "Everyone else: the server browser's LAN tab lists the leader's game",
      ],
    },
    selfHost: {
      /*
       * GoldSrc default, and peer-hosted for good: a PlayBound dedicated
       * server is not merely unbuilt, it is not possible with this game.
       *
       * hlds.exe ships in the package and suggests otherwise, but liblist.gam
       * names the server library as gamedll "cl_dlls/hl.dll" — a Windows DLL.
       * Linux HLDS loads dlls/<name>_i386.so, and the package contains no .so
       * of any kind, because Cry of Fear never shipped a Linux server build.
       * Hosting it on the VPS would mean running hlds.exe under Wine.
       */
      port: 27015,
      protocol: "udp",
      verified: false,
    },
    notes:
      "Four-player co-op campaign on a GoldSrc listen server — the leader's PC is the room; no PlayBound dedicated server is possible (Windows-only gamedll). The Steam emulator pins the command line, so joins go through the in-game LAN browser on the shared segment rather than +connect.",
  },

  "call-of-duty-mobile": {
    gameSlug: "call-of-duty-mobile",
    client: { inGameJoinPrompt: true, inGameSteps: ["Add each other as friends in the game first.", "Invite everyone to your lobby before choosing a mode."] },
    title: "Call of Duty: Mobile",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Activision servers only. PlayBound provides party & presence.",
  },

  pixreveal: {
    gameSlug: "pixreveal",
    title: "PixReveal",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Hosted web platform. PlayBound coordinates party launch.",
  },

  "rainbow-six-siege": {
    gameSlug: "rainbow-six-siege",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Open Ubisoft Connect and add your squadmates using their Ubisoft names.",
      "Send squad invites from Siege. Check crossplay settings and pick a playlist everyone in the squad can enter.",
    ] },
    title: "Tom Clancy's Rainbow Six Siege",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Ubisoft servers only. PlayBound provides party launch & presence.",
  },

  "where-winds-meet": {
    gameSlug: "where-winds-meet",
    title: "Where Winds Meet",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Choose whose world to visit and add one another as friends. Everyone needs to have unlocked co-op.",
        "The host opens the Social menu and invites friends into their world. Accept the visit and meet up there. Some story quests require solo play.",
      ],
    },
    notes: "Official game servers only. PlayBound provides party launch & presence.",
  },

  "war-thunder": {
    gameSlug: "war-thunder",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "In the hangar, find each pilot in Contacts and invite them to your squad.",
      "Agree on a mode and a vehicle lineup. Squadmates ready up first, then the leader starts the search.",
    ] },
    title: "War Thunder",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Gaijin servers only. PlayBound provides party launch & presence.",
  },

  "quake-champions": {
    gameSlug: "quake-champions",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Leave matchmaking and return to the main menu. Add each player by their Quake Champions name.",
      "Open Friends and use the invite button beside each player. Wait for the party to form before searching for a match.",
    ] },
    title: "Quake Champions",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Bethesda servers only. PlayBound provides party launch & presence.",
  },

  enlisted: {
    gameSlug: "enlisted",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "In the main menu, use Contacts to find each player by their in-game name and invite them to your group.",
      "Choose the same army and a compatible mode. Check that the whole group is ready before entering battle.",
    ] },
    title: "Enlisted",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Gaijin servers only. PlayBound provides party launch & presence.",
  },

  "asphalt-legends": {
    gameSlug: "asphalt-legends",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "One driver creates a private lobby, chooses a track and invites the others.",
      "Accept the invite in Asphalt Legends. Check every driver is in the same lobby before starting the race.",
    ] },
    title: "Asphalt Legends",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Gameloft servers only. PlayBound provides party launch & presence.",
  },

  "strikers-club": {
    gameSlug: "strikers-club",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Share your in-game names and have one player invite the others to a party in Strikers Club.",
      "Check the roster together before the leader queues. Agree on who will cover goal and who will push forward.",
    ] },
    title: "Strikers Club",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official game servers only. PlayBound provides party launch & presence.",
  },

  "slapshot-rebound": {
    gameSlug: "slapshot-rebound",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "For a private match, have one skater create a custom game. Share its name and password in party chat.",
      "Join that custom game and pick sides. If you want to play on the same team in matchmaking, form a party instead.",
    ] },
    title: "Slapshot: Rebound",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official Slapshot matchmaking. PlayBound provides party launch & presence.",
  },

  brawlhalla: {
    gameSlug: "brawlhalla",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Choose Custom Game Room and create a private room. Share the room number in party chat.",
      "Choose Join Room and enter that number. Check teams and rules together before everyone locks in a Legend.",
    ] },
    title: "Brawlhalla",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Official online lobbies & matchmaking. PlayBound orchestrates party & presence.",
  },

  "counter-strike-2": {
    gameSlug: "counter-strike-2",
    title: "Counter-Strike 2",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "udp",
    host: {
      port: 27030,
      protocol: "udp",
      binaryHint: "cs2.sh",
    },
    client: {
      launchArguments: ["+connect", "{host}:{port}"],
    },
    notes: "Automated VPS dedicated server via SRCDS + direct in-game +connect.",
  },

  valorant: {
    gameSlug: "valorant",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Share your Riot ID, including the part after #. Sign in on the same regional shard and add each other in VALORANT.",
      "Invite everyone to one party. If Competitive is unavailable for this group, choose an eligible mode together.",
    ] },
    title: "Valorant",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Riot Games official matchmaking & servers.",
  },

  "league-of-legends": {
    gameSlug: "league-of-legends",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Use the same League server. Add your teammates by Riot ID, including the tag after #.",
      "Pick a queue and invite your friends from the lobby. Wait for everyone to join before selecting Find Match.",
    ] },
    title: "League of Legends",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Riot Games official matchmaking.",
  },

  "dota-2": {
    gameSlug: "dota-2",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "In Dota, open the friends list and invite the other players to your party.",
      "Agree on a game mode and matchmaking region. For a Workshop game, join the same Arcade lobby instead.",
    ] },
    title: "Dota 2",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Valve official matchmaking.",
  },

  warframe: {
    gameSlug: "warframe",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Set matchmaking to Invite Only. Use the plus beside your squad or type /invite followed by a Tenno’s name.",
      "Once everyone appears in the squad, select a mission on the Star Chart and wait for the votes.",
    ] },
    title: "Warframe",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "Digital Extremes matchmaking & squad invites.",
  },

  "apex-legends": {
    gameSlug: "apex-legends",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Open Friends in the lobby. Use Find Friend to look up each player by their EA Public ID.",
      "Invite the squad from your friends list. Check that everyone appears in the lobby before the leader selects a mode.",
    ] },
    title: "Apex Legends",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "EA / Respawn matchmaking.",
  },

  "genshin-impact": {
    gameSlug: "genshin-impact",
    client: { inGameJoinPrompt: true, inGameSteps: [
      "Everyone needs Adventure Rank 16 and the same server. Pick a host whose World Level is no higher than anyone else’s.",
      "In Friends, find the host and request to join. The host accepts each request. A quest can temporarily lock co-op.",
    ] },
    title: "Genshin Impact",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    notes: "HoYoverse co-op world join.",
  },

  openhv: {
    gameSlug: "openhv",
    title: "OpenHV",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "tcp",
    host: {
      port: 1255,
      protocol: "tcp",
      binaryHint: "OpenHV.Server",
    },
    client: {
      launchArguments: ["Server.Connect={host}:{port}"],
    },
    selfHost: {
      port: 1255,
      protocol: "tcp",
      verified: true,
      inGameSteps: ["Multiplayer", "Host Game"],
    },
    notes: "Hard Vacuum RTS on OpenRA engine with automated dedicated and self-hosted TCP rooms.",
  },

  "re-volt-rvgl": {
    gameSlug: "re-volt-rvgl",
    title: "Re-Volt (RVGL)",
    tier: "tier2_automated_server",
    adapterType: "managed-server",
    protocol: "udp",
    host: {
      port: 2310,
      protocol: "udp",
      binaryHint: "rvgl",
    },
    client: {
      launchArguments: ["-lobby", "{host}:{port}"],
    },
    selfHost: {
      port: 2310,
      protocol: "udp",
      verified: true,
      inGameSteps: ["Multiplayer", "Host Game", "Lobby"],
    },
    notes: "Cross-platform RVGL engine with automated dedicated and direct P2P lobby hosting.",
  },

  "renegade-x": {
    gameSlug: "renegade-x",
    title: "Renegade X",
    tier: "tier1_improved",
    adapterType: "direct-ip",
    protocol: "udp",
    client: {
      launchArguments: ["{host}:{port}"],
    },
    selfHost: {
      port: 7777,
      protocol: "udp",
      verified: true,
      inGameSteps: [
        "The host starts a LAN or Internet server in Renegade X and chooses the map.",
        "When the host is ready, select Join Game in PlayBound. Check the map and team before spawning.",
      ],
    },
    notes: "Unreal Engine 3 C&C Renegade reboot with player-hosted servers (Windows only).",
  },

  exult: {
    gameSlug: "exult",
    title: "Exult",
    tier: "tier1_improved",
    adapterType: "virtual-lan",
    protocol: "custom",
    virtualLan: {
      requiresBroadcast: true,
    },
    selfHost: {
      port: 9999,
      protocol: "both",
      verified: true,
      inGameSteps: ["Start Exult", "Couch / Local Play"],
    },
    notes: "Ultima VII engine recreation with local party and shared controller play.",
  },

  /*
   * SRB2Kart v1.6: PlayBound runs the dedicated server (built from the
   * official v1.6 source). Clients must be the same v1.6 release.
   */
  "sonic-robo-blast-2-kart": {
    gameSlug: "sonic-robo-blast-2-kart",
    title: "Sonic Robo Blast 2 Kart",
    tier: "tier1_improved",
    adapterType: "managed-server",
    protocol: "udp",
    host: { port: 5029, protocol: "udp", binaryHint: "srb2kart" },
    client: {
      launchArguments: ["-connect", "{host}:{port}"],
      inGameSteps: ["If the game opens at its menu, choose Multiplayer → Join Game and enter the PlayBound server address and port"],
    },
  },
  "hurry-curry": {
    gameSlug: "hurry-curry",
    title: "Hurry Curry!",
    tier: "tier1_improved",
    adapterType: "managed-server",
    /*
     * TCP, port 27032. The client speaks WebSocket + JSON, which is TCP —
     * this said UDP on port 8888, which is not a port the game uses at all,
     * so the firewall opened the wrong protocol on the wrong port and no
     * client could ever complete a handshake. Authoritative source is the
     * project's own protocol.md "Ports" section:
     *   443   – all uses with TLS (wss)
     *   27032 – game server WebSocket
     *   27033 – registry API HTTP
     *   27034 – lobby server WebSocket
     */
    protocol: "tcp",
    host: {
      port: 27032,
      protocol: "tcp",
      binaryHint: "hurrycurry-server",
    },
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "In the game menu, click Play / Connect",
        "Paste the server address (copied to clipboard automatically) and click Join",
      ],
    },
    selfHost: {
      port: 27032,
      protocol: "tcp",
      verified: true,
      inGameSteps: [
        "Host: PlayBound starts hurrycurry-server on port 27032",
        "Friends: In-game → Join Game → connect to the host's address on port 27032",
      ],
    },
    virtualLan: {
      inGameSteps: [
        "Host: Click Join Game to start the kitchen",
        "Friends: Click Join Game to connect over the party network",
      ],
    },
    notes:
      "Cooperative kitchen game. WebSocket/JSON over TCP 27032 (or 443 with TLS). " +
      "Public servers announce themselves to registry.hurrycurry.org, which is where " +
      "the server list and player counts come from.",
  },

  "pokemon-blaze-online": {
    gameSlug: "pokemon-blaze-online",
    title: "Pokémon Blaze Online",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameSteps: [
        "Open Pokémon Blaze Online and sign in with your own trainer account. Meet on the same map and compare trainer names.",
        "Select the other trainer and invite them to your party. For shared adventure battles, pair up as a Co-op Duo.",
      ],
    },
    notes:
      "Full MMORPG infrastructure managed by the PBO team. Connect handles party launch and presence while world sync, trades, and battles operate on official servers.",
  },

  pokemmo: {
    gameSlug: "pokemmo",
    title: "PokeMMO",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameSteps: [
        "Launch PokeMMO from PlayBound.",
        "If this is your first run, supply your legal ROM files (Black/White required) in the prompt.",
        "Log in with your PokeMMO account, select your server/channel, and meet friends in any shared region.",
      ],
    },
    notes:
      "Official multi-region MMO infrastructure. Connect synchronizes your party launch and presence; gameplay, battles, tournaments, and trading run through official PokeMMO game servers.",
  },

  "hawken-hawkening": {
    gameSlug: "hawken-hawkening",
    title: "Hawken: Hawkening",
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
    client: {
      inGameSteps: [
        "Register your callsign on hawakening.com.",
        "Launch Hawkening from PlayBound with your squad in Connect.",
        "Log into the client and queue for 6v6 matchmaking or select a community dedicated server.",
      ],
    },
    notes:
      "Official community server revival infrastructure. Connect handles squad party launch and presence while dedicated servers run high-mobility 6v6 mech battles.",
  },
  // The first game on Connect's native transport: rollback netcode over a
  // WebRTC data channel, rooms and signaling from /api/multiplayer/.../sessions,
  // STUN/TURN from the VPS. Sign-in, friends and invites happen in-game
  // through /api/game-auth/* and /api/play-invites (with connectCode).
  "hyperdisc-arena": {
    gameSlug: "hyperdisc-arena",
    title: "HyperDisc Arena",
    tier: "tier1_improved",
    adapterType: "playbound-native",
    protocol: "custom",
    notes:
      "Online 1v1 in-game: Online > invite a friend, or host and share the room code. No ports, no IPs; Connect STUN/TURN handles the route.",
  },
  "reticulating-splines": {
    gameSlug: "reticulating-splines", title: "Reticulating Splines", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "tcp",
    virtualLan: {
      requiresBroadcast: false, hostPort: 20000,
      inGameSteps: [
        "Use the same network build. Host: open Multiplayer, choose Host, select a mode and start the lobby.",
        "Guests: choose Join and direct connection, then enter the host's PlayBound network address and TCP port 20000.",
        "Everyone must ready up before the host starts. Only the host saves the shared city.",
      ],
    },
    notes: "Experimental 2–8 player client-hosted multiplayer. The Internet directory is a discovery service, not a dedicated simulation server.",
  },
  "sephiria": {
    gameSlug: "sephiria", title: "Sephiria", tier: "tier3_official",
    adapterType: "official", protocol: "official",
    client: {
      inGameJoinPrompt: true,
      inGameSteps: [
        "Launch the same version of Sephiria through Steam. Each player needs their own copy of the game.",
        "Use the game's online co-op lobby and invitations to bring your PlayBound party together. Up to four players can play together.",
      ],
    },
    notes: "Native online co-op. PlayBound coordinates the party; no public dedicated-server package or automatic address-based join command is confirmed.",
  },
  "disciples-2-gold": {
    gameSlug: "disciples-2-gold", title: "Disciples II Gold", tier: "tier1_improved",
    adapterType: "virtual-lan", protocol: "custom",
    client: { inGameJoinPrompt: true },
    virtualLan: {
      requiresBroadcast: true,
      inGameSteps: [
        "Everyone must launch the same Disciples II game and version from the Gold collection. Enable Windows Legacy Components > DirectPlay if the game requests it.",
        "Host: choose Multiplayer > Internet TCP/IP Connection for Direct Play, create a game and choose the quest.",
        "Guests: use the same TCP/IP option, enter the host's PlayBound network address, find the game and join its lobby.",
        "For local shared-PC play, choose Hotseat instead. Keep the host's game running throughout the session.",
      ],
    },
    notes: "Client-hosted DirectPlay multiplayer and local hotseat. No unattended dedicated-server executable is configured. Menu flow follows the Disciples II manual; physical network join remains untested.",
  },
  "frontline-zero": {
    gameSlug: "frontline-zero", title: "Frontline Zero", tier: "tier3_official",
    adapterType: "official", protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps: ["Open the browser game and use its Multiplayer screen to join the same game. PlayBound coordinates your party; the developer hosts the match."] },
    notes: "Browser multiplayer uses the official service. No PlayBound dedicated server or invented address launch arguments.",
  },
  "zeldamon": {
    gameSlug: "zeldamon", title: "Zeldamon", tier: "tier3_official",
    adapterType: "official", protocol: "official",
    client: { inGameJoinPrompt: true, requiresRoomCode: true, inGameSteps: ["Host: open Start > CO-OP > HOST and share the room code in your party.", "Friends: open Start > CO-OP > JOIN and enter that code. Keep the host's browser open."] },
    notes: "The browser game owns its co-op session. PlayBound launches the page and coordinates the party; it does not provision a dedicated game server.",
  },
  "pokemon-redstone": {
    gameSlug: "pokemon-redstone", title: "Pokémon Redstone", tier: "tier3_official",
    adapterType: "official", protocol: "official",
    client: { inGameJoinPrompt: true, inGameSteps: ["Host: enter your world and open the CO-OP option in the game menu. Share its invitation with your party.", "Friends: choose JOIN CO-OP on the title screen and use the host's invitation. Keep the host's browser open."] },
    notes: "Uses the browser game's own co-op implementation, not a PlayBound dedicated server.",
  },
};

/**
 * Returns the multiplayer adapter definition for a game slug, or an official fallback.
 */
/**
 * Alternative spellings that resolve to a real adapter.
 *
 * Kept as aliases rather than duplicate entries: a second copy of a game's
 * config is free to drift from the first, and nothing announces when it has.
 * Every key here is a slug some other part of the system genuinely uses —
 * HOSTABLE_GAMES and the agent's recipes both call 0 A.D. "0-ad" — so the
 * lookup has to answer to it even though the catalog does not.
 */
const ADAPTER_SLUG_ALIASES: Record<string, string> = {
  bigboard: "bigboard-games",
  rimworld: "rimworld-together",
  "0-ad": "0ad",
  openmohaa: "medal-of-honor-allied-assault",
  opentyrian: "opentyrian-2000",
  opene2140: "earth-2140-trilogy",
  "hindstrike-homebrew-retroarch": "hindstrike",
};

/**
 * Adapter keys that intentionally do not name a catalog game.
 *
 * Two reasons, both legitimate:
 *   - alternative spellings of a live game (see ADAPTER_SLUG_ALIASES)
 *   - a title that is now an edition of another game rather than its own
 *     catalog entry, whose adapter is still consulted through the parent
 *
 * Everything not listed here and not in the catalog is a genuine orphan: a
 * game was renamed or removed and its adapter was left behind, where it looks
 * live and does nothing. findOrphanedAdapters reports those.
 */
const EXPECTED_NON_CATALOG_ADAPTERS: ReadonlySet<string> = new Set([
  // Alternative spellings.
  "0-ad",
  "opentyrian",
  "opene2140",
  "marathon",
  "alephone",
  "aleph-one",
  "hindstrike-homebrew-retroarch",
  // Now editions of another game.
  "keeperfx", // Dungeon Keeper
  "tes3mp", // Morrowind
  // Live catalog / launcher-install slug; not yet in the seed games.ts file.
  "assaultcube",
  "hindstrike",
  // RetroArch netplay ROM game; pending catalog entry.
  "baseball-stars",
  // PlayBound-native multiplayer game; its catalog entry is added through
  // the admin panel (docs/new-game-checklist.md), not from code.
  "hyperdisc-arena",
]);

/**
 * Adapters whose game no longer exists in the catalog.
 *
 * Cannot live in the unit suite — it needs the live catalog — so the daily
 * catalog-versions cron calls it. OpenLara is the case that prompted it:
 * it became the engine behind Tomb Raider 1+2+3's editions, its own catalog
 * entry went away, and its adapter stayed behind pointing at nothing.
 */
export function findOrphanedAdapters(liveGameSlugs: Iterable<string>): string[] {
  const live = new Set([...liveGameSlugs].map((s) => String(s || "").toLowerCase()));
  return Object.keys(MULTIPLAYER_ADAPTERS)
    .filter((slug) => !live.has(slug) && !EXPECTED_NON_CATALOG_ADAPTERS.has(slug))
    .sort();
}

const DEFAULT_TIER: Record<MultiplayerAdapterType, MultiplayerTier> = {
  "playbound-native": "tier1_improved",
  "managed-server": "tier2_automated_server",
  "direct-ip": "tier2_automated_server",
  "virtual-lan": "tier2_automated_server",
  official: "tier3_official",
};

/** A catalog `integrations.multiplayer` block as an adapter. Catalog wins over this file. */
function catalogAdapter(key: string, fallbackTitle: string): GameMultiplayerAdapter | null {
  const cfg = catalogIntegrations(key)?.multiplayer;
  if (!cfg) return null;
  return {
    gameSlug: key,
    title: fallbackTitle,
    tier: cfg.tier ?? DEFAULT_TIER[cfg.adapterType],
    adapterType: cfg.adapterType,
    ...(cfg.protocol ? { protocol: cfg.protocol } : {}),
    ...(cfg.host ? { host: cfg.host } : {}),
    ...(cfg.client ? { client: cfg.client } : {}),
    ...(cfg.virtualLan ? { virtualLan: cfg.virtualLan } : {}),
    ...(cfg.selfHost ? { selfHost: cfg.selfHost } : {}),
    ...(cfg.notes ? { notes: cfg.notes } : {}),
  };
}

export function getMultiplayerAdapter(gameSlug: string): GameMultiplayerAdapter {
  const key = String(gameSlug || "").toLowerCase();
  const fromCatalog = catalogAdapter(key, MULTIPLAYER_ADAPTERS[key]?.title ?? key);
  if (fromCatalog) return fromCatalog;
  if (MULTIPLAYER_ADAPTERS[key]) {
    return MULTIPLAYER_ADAPTERS[key];
  }
  const aliased = ADAPTER_SLUG_ALIASES[key];
  if (aliased && MULTIPLAYER_ADAPTERS[aliased]) {
    return MULTIPLAYER_ADAPTERS[aliased];
  }
  return {
    gameSlug: key,
    title: key,
    tier: "tier3_official",
    adapterType: "official",
    protocol: "official",
  };
}

/**
 * Returns true if PlayBound actively provisions, connects, or hosts multiplayer for this game.
 */
export function isPlayBoundManagedMultiplayer(gameSlug: string): boolean {
  const adapter = getMultiplayerAdapter(gameSlug);
  return adapter.adapterType !== "official";
}

/**
 * Returns the tier classification of the title.
 */
export function getMultiplayerTier(gameSlug: string): MultiplayerTier {
  return getMultiplayerAdapter(gameSlug).tier;
}

/**
 * Returns the overlay config when this game reaches its friends over a shared
 * LAN segment rather than an address, else null.
 */
export function getVirtualLanConfig(gameSlug: string): VirtualLanConfig | null {
  const adapter = getMultiplayerAdapter(gameSlug);
  if (adapter.adapterType === "official") return adapter.virtualLan ?? null;
  if (adapter.adapterType === "virtual-lan" || adapter.adapterType === "direct-ip") {
    return adapter.virtualLan || {};
  }
  // A managed game whose client can host still needs the overlay when the
  // leader chooses My computer. The host-mode gate decides whether that
  // choice is offered; this function only supplies the network config.
  return adapter.host?.port ? adapter.virtualLan || {} : null;
}

/** In-game clicks still required after Connect joins a managed-server title. */
export function getHostedInGameSteps(gameSlug: string, edition?: string | null, partyGame = gameSlug, serverName?: string | null): string[] {
  if (gameSlug === "battlefield-1943-reborn") return ["Launch Battlefield 1943 Reborn and open the server browser.", "Choose Direct Connect and enter the host address and UDP port shown by PlayBound."];
  if (gameSlug === "mechwarrior-living-legends" && (!edition || edition === "base" || edition === "official")) {
    return [
      "Start MechWarrior: Living Legends 0.20.2 and sign in to multiplayer.",
      serverName
        ? `Open Internet Games and double-click "${serverName}" to join.`
        : "Open Internet Games when the server is ready. Double-click the server name shown in your party.",
      "Check that everyone is on the same team before spawning.",
    ];
  }
  if (gameSlug === "firestorm") {
    return ["Update Firestorm in Totem Arts Game Centre, then press Join Game here. It opens straight into the party's server.", "On the same team, hold Tab and click the middle mouse button to select the same squad. Choose a spawn and press Space."];
  }
  if (gameSlug === "quake-ii-original") {
    return ["Launch Quake II (Original), not Enhanced or RTX", "Join the PlayBound room from Multiplayer or enter connect <server address>:<port> in the console"];
  }
  if (gameSlug === "soldier-of-fortune-platinum-edition") {
    return ["Launch the same edition as the party's server: the Platinum 1.07f game or openMERC", "Open Multiplayer and connect to the PlayBound server address and port shown in this party"];
  }
  const adapter = getMultiplayerAdapter(gameSlug);
  const cfg = catalogIntegrations(partyGame);
  if (cfg?.party?.enabled === false) return [];
  // The stored steps describe the public server list, not the party's own room.
  if (isPartyOnlyGame(gameSlug)) return PARTY_ONLY_GAMES[gameSlug].menu ? [PARTY_ONLY_GAMES[gameSlug].menu] : [];
  if (cfg?.multiplayer) return cfg.multiplayer.client?.inGameSteps ?? [];
  if (adapter.client?.inGameSteps?.length) return adapter.client.inGameSteps;
  return roomJoinSteps(partyGame, edition, "dedicated");
}

function minecraftPartySteps(edition?: string | null): string[] {
  if (edition === "bedrock" || edition === "minecraft-bedrock") return ["Launch Minecraft for Windows (Bedrock Edition) on PC.", "Open Play, then Servers. Add the host's address and Bedrock port as separate fields, save, and join."];
  if (edition === "java" || edition === "minecraft-java") return ["Launch Java Edition using the server's Minecraft version and mod loader.", "Choose Multiplayer, then Direct Connection. Enter the server address, including the port supplied by the host."];
  return ["Agree on Java Edition or Bedrock Edition with your party. Use a server that supports that edition.", "On Java, enter the address in Multiplayer. On Bedrock for Windows, add the address and port under Play → Servers."];
}

export function usesUnboundLobby(gameSlug: string, editionSlug?: string | null): boolean {
  return gameSlug === "command-conquer-generals-zero-hour" && editionSlug === "zero-hour-unbound";
}

function usesRebellionLobby(gameSlug: string, editionSlug?: string | null): boolean {
  return gameSlug === "star-wars-empire-at-war-gold-pack" && editionSlug === "rebellion-2";
}

// These clients arrange their own sessions. A stock server picker or the
// parent game's listen-server command would target a different game.
const clientLobbies = new Map<string, string[]>([
  ["supreme-commander-gold-edition:forged-alliance-forever", [
    "Launch Forged Alliance Forever and sign in. Point the FAF client to your installed Forged Alliance game.",
    "One commander hosts a custom game in FAF. Share the game name and join through the FAF client. Let maps and mods finish downloading before you ready up.",
  ]],
  ["alien-swarm:lambda-wars", [
    "Launch Lambda Wars in Steam. Have one player create a multiplayer lobby and share its name.",
    "Join that lobby and choose a team before the host starts. Check that nobody who wants to play is spectating.",
  ]],
  ["medal-of-honor-allied-assault:moh-coop-trilogy", [
    "Launch Medal of Honor Ultimate Assault on the same release. The host chooses a co-op mission and shares the server address with the squad.",
    "Join the host from the co-op client. Check the mission name before loading in. The regular Allied Assault server list includes competitive matches.",
  ]],
  ["star-wars-empire-at-war-gold-pack:browser-edition", [
    "Open the Browser Edition and select your own Empire at War game folder. Set a display name your friends will recognize.",
    "Choose the same game or expansion. One player hosts an online match and shares the lobby name so everyone can join in their browser.",
  ]],
  ["total-annihilation-commander-pack:open-annihilation", [
    "Open Multiplayer in Open Annihilation and choose TCP/IP. The host creates a game and shares a reachable address with the group.",
    "Join that address. Check the map and teams in the battle room before starting.",
  ]],
  ["total-annihilation-commander-pack:ta-reborn", [
    "Start TA Reborn on the same engine version. Compare the map and enabled mods before one player hosts a multiplayer battle.",
    "Share the host's connection details in party chat. Join from TA Reborn and check that every commander has a starting position.",
  ]],
]);

function clientLobby(game: string, edition?: string | null) {
  return edition ? clientLobbies.get(game + ":" + edition) : undefined;
}

export function usesEditionLobby(gameSlug: string, editionSlug?: string | null): boolean {
  return usesUnboundLobby(gameSlug, editionSlug) || usesRebellionLobby(gameSlug, editionSlug)
    || !!clientLobby(gameSlug, editionSlug);
}

// These editions keep the base transport. Match the actual mod loaded on
// both sides without offering its directions to the retail game or a sibling.
const quakeMods = new Map([
  ["cpma", "Challenge ProMode Arena (CPMA)"], ["defrag", "DeFRaG"],
  ["excessive-plus", "Excessive Plus"], ["osp2-be", "OSP2-BE"], ["true-combat", "True Combat"],
]);
const ut2004Mods = new Map([
  ["airbuccaneers", "AirBuccaneers"], ["alien-swarm", "Alien Swarm (UT2004)"],
  ["chaosut2-evolution", "ChaosUT2: Evolution"], ["deathball", "DeathBall"],
  ["defence-alliance-2", "Defence Alliance 2"], ["red-orchestra", "Red Orchestra: Combined Arms"],
  ["troopers-dawn-of-destiny", "Troopers: Dawn of Destiny"],
]);
// The first mission labels in COOP UP differ from the edition titles.
const freeSpaceMods = new Map<string, { title: string; first?: string }>([
  ["freespace-upgrade", { title: "FreeSpace Upgrade" }],
  ["co-op-campaign", { title: "FreeSpace 2 Co-op Campaign", first: "FreeSpace 2 COOP UP - Part 01" }],
  ["great-war-co-op", { title: "The Great War Co-op", first: "FREESPACE COOP UP PART 1" }],
  ["silent-threat-reborn-co-op", { title: "Silent Threat: Reborn Co-op", first: "Silent Threat: Reborn Part 1" }],
]);

/** These two optional LAN guides assume a specific client and transport. */
export function hasLanClient(game: string, edition?: string | null) {
  if (!edition || edition === "official" || edition === "base") return true;
  const custom = catalogIntegrations(game)?.multiplayer;
  if (custom) return !custom.virtualLan?.baseOnly;
  if (game === "quake-iii-arena") return quakeMods.has(edition);
  return game !== "staxel";
}

function editionSetup(game: string, edition?: string | null) {
  const mod = game === "quake-iii-arena" && quakeMods.get(edition ?? "");
  if (mod) return "Everyone launches " + mod + " from Editions. Check the mod version and map pack against the server before joining.";
  if (game === "mount-and-blade-warband" && edition === "the-deluge")
    return "Select The Deluge in the Warband launcher. Check everyone has the same module version before opening Multiplayer.";
}

export function lanPartySteps(game: string, edition: string | null | undefined, steps: string[]): string[] {
  if (!hasLanClient(game, edition)) return [];
  if (catalogIntegrations(game)?.party?.enabled === false) return [];
  // A direct connection can use the party network without LAN discovery.
  // Prefer the overlay's own steps, then the verified host's instructions.
  if (!steps.length && (!edition || edition === "official" || edition === "base")) {
    const host = getMultiplayerAdapter(game).selfHost;
    if (host?.verified && host.inGameSteps?.length) return host.inGameSteps;
    if (!catalogIntegrations(game)?.multiplayer && game === "dune-legacy") return [
      "On the same Dune Legacy build, the host opens Multiplayer and creates an Internet game.",
      "In Multiplayer, choose Internet Game and enter the host’s party address. Use the host’s game port, normally 28747.",
    ];
    if (!catalogIntegrations(game)?.multiplayer && game === "veloren") return [
      "The host starts a Veloren server that matches everyone’s game version. Leave the server running while you play.",
      "Once it’s ready, join from PlayBound and sign in to that server. Choose characters and agree on a meeting point.",
    ];
  }
  if (game === "star-wars-jedi-knight-jedi-academy" && edition === "movie-battles-ii") {
    return ["Launch Movie Battles II on matching builds first. Choose a map installed on every PC.", ...steps];
  }
  const setup = game === "arma-3" && edition === "cold-war-rearmed-iii"
    ? "Load the host's Cold War Rearmed III preset, required items and Missions pack before joining."
    : editionSetup(game, edition);
  if (setup) return [setup, ...steps];
  if (steps.length || catalogIntegrations(game)?.multiplayer) return steps;
  return roomJoinSteps(game, edition, "self");
}

export function getOfficialPartySteps(gameSlug: string, hostMode: PartyHostMode | null, editionSlug?: string | null): string[] {
  const cfg = catalogIntegrations(gameSlug);
  if (cfg?.party?.enabled === false) return [];
  const retail = !editionSlug || editionSlug === "official" || editionSlug === "base";
  const key = gameSlug + ":" + editionSlug;
  const custom = cfg?.multiplayer;
  if (gameSlug === "the-lords-game" && retail && hostMode === "couch" && cfg?.couch?.mode === "online") return [
    "Connect your guest before launching. On the host PC, enable Steam Input for the guest controller and choose a keyboard and mouse layout with mouse movement and both clicks.",
    "Start Hotseat and assign one human realm to each player. Take turns moving the same pointer. Everyone sees the active realm.",
    "For separate screens, switch to In-game lobby and join an online campaign from your own copies.",
  ];
  const guide = editionPartyGuides.get(key);
  if (!hostMode && guide && custom?.adapterType === "official" && custom.client?.inGameSteps?.length) {
    return custom.client.inGameSteps;
  }
  if (!hostMode && guide && getMultiplayerAdapter(gameSlug).adapterType === "official") return [...guide];
  const shard = shardNames.get(key);
  if (!custom && shard && (!hostMode || hostMode === "public")) {
    const rendezvous = gameSlug === "asherons-call"
      ? "Meet by the same town’s lifestone and recruit each other into a fellowship."
      : "Choose the same realm before creating characters. Swap character names and invite each other to a group.";
    return ["Everyone needs a character on " + shard + ". Check the selected server before signing in.", rendezvous];
  }
  if (!custom && gameSlug === "zero-k" && hostMode === "public") return [
    "Open Multiplayer and find the battle selected in your party. Check the room name, map and game mode.",
    "Join that battle and choose a team. Make sure everyone is playing before you ready up.",
  ];
  if (!custom && retail && !hostMode && gameSlug === "cry-of-fear") return [
    "Everyone needs the same network and game version. PlayBound can open the game for your party, but this mode doesn’t connect separate networks.",
    "One player hosts a co-op game and picks a campaign. Everyone else finds the host on the server browser’s LAN tab.",
  ];
  if (!custom && hostMode === "public") {
    const steps = roomJoinSteps(gameSlug, editionSlug, "public");
    if (steps.length) return steps;
    if (retail && gameSlug === "beyond-all-reason") return [
      "Open Multiplayer and find the battle selected by your party. Match the room name, map and game mode.",
      "Check there’s room for everyone to play. Take a player slot instead of spectating, choose teams and ready up.",
    ];
    if (retail && gameSlug === "renegade-x") return [
      "Join the selected Renegade X server. If the launcher opens instead, choose Join IP and enter the address and port from the party.",
      "Check the map and team with your friends before spawning.",
    ];
    if ((retail && (gameSlug === "freeciv" || gameSlug === "veloren")) ||
        (gameSlug === "ysoccer" && (retail || editionSlug === "ysoccer-tournament")) ||
        (gameSlug === "star-wars-jedi-knight-ii" && (retail || editionSlug === "jk2mv"))) {
      return getMultiplayerAdapter(gameSlug).client?.inGameSteps ?? [];
    }
  }
  if (gameSlug === "core-keeper" && hostMode === "dedicated") {
    return getMultiplayerAdapter(gameSlug).client?.inGameSteps ?? [];
  }
  if (!custom && gameSlug === "flightgear" && (hostMode === "public" || hostMode === "dedicated")) return [
    "Pick a different callsign for each pilot. Choose the same airport and share the ICAO code and parking positions before launching.",
    "Join the selected server and look for your crew in the pilot list. Agree on a runway and take turns entering it.",
  ];
  if (!custom && gameSlug === "srb2" && hostMode === "public") return [
    "Match the SRB2 version and add-ons. Join the same server from the party and check the zone and mode.",
    "If joining manually, use Multiplayer and select that server or enter its address and port.",
  ];
  // These public world pickers still leave the final rendezvous to the players.
  // Use the selected catalog adapter so an override can replace or revoke it.
  if (hostMode === "public" && (gameSlug === "old-school-runescape" || gameSlug === "asherons-call")) {
    const world = getMultiplayerAdapter(gameSlug);
    return world.adapterType === "official" ? world.client?.inGameSteps ?? [] : [];
  }
  if (gameSlug === "dune-2000" && editionSlug === "opend2k") return [
    "Everyone needs the same OpenD2K version and their own Dune 2000 files. Open Multiplayer, then Internet.",
    "The host chooses a mode and map, selects Host private game and shares the room code in party chat.",
    "Paste the room code on the Internet tab, choose your house and select Ready.",
  ];
  if ((hostMode === "public" || !hostMode) && gameSlug === "team-fortress-2" && editionSlug === "tf2-classified") return [
    "Launch Team Fortress 2 Classified from Steam. Everyone needs the same version of Classified.",
    "Pick a Classified server with room for the group. Share its name and join it from the game's server browser.",
  ];
  if (hostMode !== null) return [];
  const versus = nativeVersusGuides.get(gameSlug);
  if (retail && versus && !custom) return [...versus];
  const lobby = clientLobby(gameSlug, editionSlug);
  if (lobby) return [...lobby];
  const utMod = gameSlug === "unreal-tournament-2004" && ut2004Mods.get(editionSlug ?? "");
  if (utMod) return [
    "Launch " + utMod + " from Editions. Check the mod version and map files match the host's copy before joining.",
    "Pick a server running " + utMod + " and share its address and port in party chat. Join that address from the mod's multiplayer menu.",
  ];
  // https://wiki.hard-light.net/index.php/Multiplayer_Getting_Started_Guide
  const flight = gameSlug === "freespace-2" && freeSpaceMods.get(editionSlug ?? "");
  if (flight) return [
    "Launch " + flight.title + " on every PC. Match the release and enabled mods, select a multiplayer pilot and enter the Ready Room.",
    flight.first
      ? "For a new campaign, the host selects “" + flight.first + "” and shares the game name. Wait for the host to accept each debrief before continuing."
      : "Host a multiplayer mission and share the game name. For the full story together, everyone needs the separate FreeSpace 2 Co-op Campaign edition.",
    "Select the game while its status is Forming and click Join. If the briefing has started, ask the host to return to the lobby.",
  ];
  const setup = editionSetup(gameSlug, editionSlug);
  if (setup) return [setup, gameSlug === "quake-iii-arena"
    ? "Choose a server running this mod. To join by address, open the console and enter /connect followed by the server address and port."
    : "Share the server name and look for The Deluge in the server list. A Native server runs a different module."];
  if (usesRebellionLobby(gameSlug, editionSlug)) return [
    "Both players open Rebellion 2 on the same version. In Multiplayer, one player selects Host Game.",
    "The other player selects Refresh, picks the host’s game, then selects Join Game. Take opposite sides and ready up.",
  ];
  if (usesUnboundLobby(gameSlug, editionSlug)) return [
    "Start Zero Hour Unbound on the same build with matching mods. Have one player host a game.",
    "Join the host's game through https://zerohourunbound.com/play and let the browser open Unbound.",
  ];
  // The fallback describes retail play. It must not turn a solo expansion
  // (including a similarly named campaign) into a multiplayer client.
  if (!retail && (Object.hasOwn(nativePartyGuides, gameSlug) || gameSlug === "diablo-hellfire")) return [];
  if (gameSlug === "resident-evil" && editionSlug !== "shattered") return [];
  if (editionPartyClients[gameSlug] && editionSlug !== editionPartyClients[gameSlug]) return [];
  const adapter = getMultiplayerAdapter(gameSlug);
  if (adapter.adapterType !== "official") return [];
  if (gameSlug === "mechwarrior-3" && editionSlug === "unmech3") return nativeLobbies.unmech3.slice(1);
  if (gameSlug === "minecraft") return minecraftPartySteps(editionSlug);
  if ((gameSlug === "grand-theft-auto-v" || gameSlug === "grand-theft-auto-v-legacy") && editionSlug === "fivem") {
    return ["Open FiveM with your licensed GTA V installation. Share the same server listing or cfx.re join link.", "Join through FiveM. Complete that server's entry requirements and wait for its resources to load."];
  }
  if (adapter.client?.inGameSteps?.length) return adapter.client.inGameSteps;
  return [];
}

export function isVirtualLanGame(gameSlug: string): boolean {
  const adapter = getMultiplayerAdapter(gameSlug);
  return adapter.adapterType === "virtual-lan" || (adapter.adapterType === "official" && !!adapter.virtualLan?.inGameSteps?.length);
}

/** Every game Connect reaches by putting the party on one shared segment. */
export function listVirtualLanGames(): GameMultiplayerAdapter[] {
  const slugs = new Set([...Object.keys(MULTIPLAYER_ADAPTERS), ...catalogIntegrationEntries().map(([slug]) => slug)]);
  return [...slugs].filter(isVirtualLanGame).map(getMultiplayerAdapter);
}

/**
 * Where a party's room actually runs.
 *
 * "couch" is the odd one out: there is no room. The game has no networking at
 * all — Streets of Rage Remake and the other couch co-op titles are two people
 * on one machine — so the host runs it alone and the rest of the party send
 * their input instead, arriving as virtual pads plugged into the host's PC.
 */
export type PartyHostMode = "dedicated" | "self" | "public" | "couch";

/**
 * Self-hosting config for a game, but only once it has been verified.
 *
 * Returning null for an unverified entry is the point: config can be written
 * ahead of testing without the UI offering a mode nobody has confirmed works.
 */
export function getSelfHostConfig(gameSlug: string): SelfHostConfig | null {
  const selfHost = getMultiplayerAdapter(gameSlug).selfHost;
  return selfHost?.verified ? selfHost : null;
}

/*
 * Alternative spellings for the connect-args and port lookups below.
 *
 * An entry only belongs here when the key has no adapter of its own. Three
 * that did not have been removed: "aleph-one" and "alephone" both name real
 * adapters, so aliasing them to marathon redirected each game away from its
 * own config — harmless while the three configs happened to be identical, and
 * a silent override the moment one of them gained a port. "uqm" pointed at
 * "the-ur-quan-masters", which is not an adapter at all, so it resolved to
 * undefined exactly as an unknown slug would.
 *
 * aliasesResolve.test.ts fails on both shapes rather than relying on this
 * comment being read.
 */
const SLUG_ALIASES: Record<string, string> = {
  "0-ad": "0ad",
  openmohaa: "medal-of-honor-allied-assault",
  "marathon-infinity": "marathon",
  zandronum: "freedoom",
  revolt: "re-volt-rvgl",
  rvgl: "re-volt-rvgl",
};

/** Returns the client CLI connect template arguments, null for in-game menu join, or undefined if unknown. */
export function getConnectArgsTemplate(gameSlug: string): string[] | null | undefined {
  const canonical = SLUG_ALIASES[gameSlug] || gameSlug;
  const adapter = MULTIPLAYER_ADAPTERS[canonical];
  if (!adapter) return undefined;
  if (adapter.client?.inGameJoinPrompt) return null;
  return adapter.client?.launchArguments || null;
}

/** Returns the canonical port for the game or 0 if unknown. */
export function getDefaultGamePort(gameSlug: string): number {
  const canonical = SLUG_ALIASES[gameSlug] || gameSlug;
  const adapter = MULTIPLAYER_ADAPTERS[canonical];
  if (!adapter) return 0;
  return adapter.host?.port || adapter.selfHost?.port || 0;
}
