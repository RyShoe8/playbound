/**
 * The written part of the /hosting/[game] and /hosting/[plan] pages.
 *
 * Prices, slot ranges and game lists are read live from the plans, so none of
 * them are typed here. Everything else describes what the server recipes in
 * game-host really do: what a start loads, what a restore point holds, which
 * settings exist. Change a recipe, and check its entry here.
 */
import type { HostingTierKey } from "./tier";

export type GameHostingCopy = {
  /** Search result text, under 157 characters. */
  description: string;
  /** Opening paragraph under the page title. */
  intro: string;
  heading: string;
  points: { title: string; text: string }[];
  /** How to think about slots for this game. */
  size: string;
  questions: { q: string; a: string }[];
  /** Hosting pages to link to, closest first. */
  related: string[];
  /** One page elsewhere on the site worth reading next. */
  read?: { href: string; label: string };
};

export const GAME_HOSTING_COPY: Record<string, GameHostingCopy> = {
  mindustry: {
    description: "Rent a Mindustry server for co-op survival. An enforced player limit, a room for your whole crew and no one's PC doing the hosting.",
    intro: "A survival server where the core belongs to the group, not to whoever's laptop happens to be open. Friends drop in, lay conveyor, and leave without ending the run for anyone else.",
    heading: "What a hosted Mindustry server does differently",
    points: [
      { title: "The factory outlives the host", text: "In a peer-hosted game the map closes when the host quits. Here the drills, turrets and wave counter belong to the server, so the person who started the run is free to go to bed." },
      { title: "Survival, straight away", text: "The server opens on a survival map as soon as it starts. Each start begins a new map, so leave it running while there is a base you care about." },
      { title: "The waves do not wait", text: "The clock keeps running with nobody connected, which is half the fun and all of the danger. Before you log off, build defences for the hours when everybody is asleep." },
    ],
    size: "Two people can hold an early sector. Slots start to matter once one player is routing silicon, one is flying units and somebody has to deal with the wave arriving behind them both. Four is comfortable and eight is a proper crew.",
    questions: [
      { q: "Do friends need the same version?", a: "Yes. Mindustry only lets matching builds join. The whole group should be on the same release as the server." },
      { q: "Is the player limit real?", a: "It is. The limit is set on the server itself, so an eight-slot server turns the ninth person away instead of quietly slowing down." },
      { q: "Does anyone have to buy Mindustry?", a: "Not to play here. It is free through PlayBound and from its developer. Only the Steam copy is paid." },
    ],
    related: ["factorio", "luanti", "openttd", "warzone-2100", "freeciv"],
    read: { href: "/compare/mindustry-vs-factorio", label: "Mindustry or Factorio? See them side by side" },
  },
  factorio: {
    description: "A Factorio server that autosaves every ten minutes, pauses when everyone leaves and loads the same factory every time it starts. No PC left running.",
    intro: "One factory, one save, and it is still there on Sunday. The server loads your world every time it starts and stops the clock while nobody is connected.",
    heading: "How your Factorio world is looked after",
    points: [
      { title: "An autosave every ten minutes", text: "The server writes the save itself and keeps the last five. When somebody drives a train through the main bus, you lose minutes and not the evening." },
      { title: "It pauses when you all leave", text: "With nobody connected, time stops. Biters do not evolve, belts do not run dry, and nobody wakes up to a factory that spent the night eating itself." },
      { title: "Accounts are checked at the door", text: "Players are verified against Factorio's own accounts, and commands are limited to admins. The server is not announced in Factorio's public browser." },
    ],
    size: "Every player is another pair of hands and another opinion on where the smelting goes. Two to four people is where most shared factories live. Add slots when each person has claimed a district and wants a deputy.",
    questions: [
      { q: "Does it run Space Age?", a: "No. This is the base game. Everyone needs a copy of Factorio in the same version, with the expansion mods switched off." },
      { q: "What happens if we stop the server for a week?", a: "Your slots go back to your plan and the world stays on the server. The next start loads the save you left." },
      { q: "Can I keep a copy from before a big rebuild?", a: "Yes. A restore point copies the saves folder, separate from the game's own autosaves, and you can go back to it while the server is stopped." },
    ],
    related: ["mindustry", "openttd", "luanti", "freeciv", "veloren"],
    read: { href: "/compare/mindustry-vs-factorio", label: "Mindustry or Factorio? See them side by side" },
  },
  openra: {
    description: "OpenRA server hosting for Red Alert, Combined Arms, Romanov's Vengeance, Tiberian Dawn HD and Crystallized Nexus. One private lobby for the group.",
    intro: "One address your whole group already knows, with a lobby waiting behind it. Pick the edition once, and argue about factions and maps in the lobby where that belongs.",
    heading: "Five ways to run an OpenRA server",
    points: [
      { title: "Choose the war", text: "The base server runs Red Alert. Combined Arms, Romanov's Vengeance, Tiberian Dawn HD and Crystallized Nexus are separate server options, each running its own build of the engine." },
      { title: "The lobby does the talking", text: "Maps, teams, starting cash and tech are set in the game's lobby before each match. The server adds two switches of its own: keep bots out, or let one person start alone against them." },
      { title: "It rests when the lobby is empty", text: "OpenRA has no player cap we can enforce from outside, so these servers stop after 30 empty minutes. That makes them the exception to always-on, and it hands your slots back." },
    ],
    size: "Slots here reserve computing power, not seats, because the lobby decides how many people play. A one-against-one with a spectator is light. Eight players with full armies in Combined Arms is not, so reserve for the biggest match you plan.",
    questions: [
      { q: "Can one server switch between editions?", a: "Each edition is its own saved server. Your plan can hold several, and stopping one frees its slots for the next." },
      { q: "Why does everyone need the same edition?", a: "OpenRA matches the mod and its version exactly when someone joins. PlayBound launches the right edition for the server you pick." },
      { q: "Are the original games needed?", a: "No. OpenRA is free, and the editions listed here run without the original discs." },
    ],
    related: ["warzone-2100", "0ad", "mindustry", "freeciv", "battle-for-wesnoth"],
  },
  luanti: {
    description: "Luanti (Minetest) server hosting with one world that stays put. Player inventories and builds are kept between restarts, with restore points for both.",
    intro: "A voxel world with a fixed address. Dig a hole on Monday, and the hole, the chest beside it and the friend who fell in are all still there on Thursday.",
    heading: "One world, kept properly",
    points: [
      { title: "Every start opens the same world", text: "A Luanti server owns a single persistent world. Stopping it frees your slots and changes nothing else. The next start loads the same terrain and the same half-finished tower." },
      { title: "Players are saved with the land", text: "Inventories and positions live beside the map data, so a restore point brings back people and buildings together. The World tab can show where each saved player was standing." },
      { title: "A locked-down engine", text: "Luanti's mod security is on and no mod is given network access. That is a setting we write on every start, not one that has to be remembered." },
    ],
    size: "Luanti is light, and an idle server barely registers. Size it for the people who might be online together, not for everybody who has ever built there. A family needs four, and a classroom or a club is better served by sixteen or more.",
    questions: [
      { q: "Which game does the server run?", a: "Minetest Game, the classic set of blocks and tools. Luanti is an engine, and the other games made for it are not offered as rented servers here." },
      { q: "Is Luanti the same as Minetest?", a: "Yes. The project took the name Luanti in 2024. Older worlds, guides and server packages still say Minetest." },
      { q: "Can we roll back after someone burns the village?", a: "Yes. Restore an earlier point while the server is stopped, and the map and the players return to that moment." },
    ],
    related: ["veloren", "mindustry", "factorio", "openttd", "morrowind"],
  },
  "0ad": {
    description: "0 A.D. server hosting for two to eight players. Pick the map and the number of seats, and the match begins when the last general arrives.",
    intro: "A neutral host for ancient warfare. Nobody's home connection carries the match, and nobody's civilisation gets the short road to the server.",
    heading: "What the server decides, and what you do",
    points: [
      { title: "Seats are the starting gun", text: "The match waits until every seat is filled and then begins. A four-seat server is a four-player match, so set the number to the people who are really coming." },
      { title: "Four kinds of ground", text: "Mainland and Continent are for armies. Islands is for people who enjoy building ships, and Lake puts the water in the middle and the arguments around it. A new map is generated each time." },
      { title: "Matches, not worlds", text: "There is no campaign on the server to protect. Restore points keep your server's settings, and a replay or saved game stays with the player who made it." },
    ],
    size: "Eight is the ceiling, and that is the game's own limit rather than ours. Because the match waits for a full table, a smaller server that fills beats a big one that never starts.",
    questions: [
      { q: "Does it cost anything to play?", a: "The game is free and open source, and friends never need a subscription. The plan pays for the server." },
      { q: "Does everyone need the same release?", a: "Yes. 0 A.D. releases do not play with each other, so the group has to be on the version the server runs." },
      { q: "Is hosting better than one of us hosting?", a: "For two people in the same town, not by much. With six people in several countries, a server on a data-centre line keeps the slowest home connection from setting the pace." },
    ],
    related: ["warzone-2100", "openra", "freeciv", "battle-for-wesnoth", "unvanquished"],
  },
  openttd: {
    description: "OpenTTD server hosting for shared transport empires. The network keeps running while you sleep, your player limit is enforced and the save files are yours.",
    intro: "Trains do not care what time zone their owner lives in. A hosted network keeps moving coal while the board of directors is at work.",
    heading: "Running a railway that nobody has to babysit",
    points: [
      { title: "Years pass without you", text: "The network lives on the server, so companies can come and go. Join for twenty minutes, fix a junction, and leave the accounts to improve on their own." },
      { title: "One landscape per game", text: "OpenTTD builds its map when the game starts and plays it to the end. A restart opens a new landscape, so treat a long-running network as something you leave on." },
      { title: "Your save files are kept", text: "OpenTTD writes its autosaves into the server's own folder. Restore points copy that folder, and the World tab lists the saves inside it with their dates." },
    ],
    size: "Player slots are people connected, not companies founded, so friends who share a company still use one each. Four is plenty for a tidy network. Eight guarantees somebody builds a level crossing through your main line.",
    questions: [
      { q: "Does the version have to match?", a: "Exactly. OpenTTD refuses a client whose version differs from the server's, so agree on one release before you lay any track." },
      { q: "Can the server use JGR's Patchpack?", a: "Not as a rental. The hosted server is standard OpenTTD. The patchpack is a separate edition that you can play from its own page." },
      { q: "Can I change the map size or climate?", a: "Not from the control panel today. The server starts with OpenTTD's standard map settings." },
    ],
    related: ["factorio", "mindustry", "freeciv", "luanti", "0ad"],
  },
  morrowind: {
    description: "TES3MP server hosting for Morrowind. Characters, cells and quest progress stay on the server, with a join password and restore points for the whole world.",
    intro: "Vvardenfell with company. The server runs TES3MP, the multiplayer build of Morrowind, and remembers who stole what from whom.",
    heading: "What your Morrowind server remembers",
    points: [
      { title: "Characters live on the server", text: "Levels, inventories and journals are stored with the world and not on each player's PC. Log in from another machine and the same Dunmer is waiting where you left them." },
      { title: "The world stays changed", text: "Emptied crates stay empty and dead merchants stay dead. A restore point covers player, cell and world data together, which is a mercy when somebody kills a quest giver." },
      { title: "A password and a tone", text: "You can set the server's name, a join password and the style it advertises, from Co-op to Roleplay to Permadeath. The style is a label. The rules still come from the server's scripts." },
    ],
    size: "Morrowind was built for one hero, and it is at its best with two to four people who like to wander. A roleplay town wants more. The limit is enforced, so leave a slot spare for whoever turns up late.",
    questions: [
      { q: "What does each player need?", a: "Their own copy of Morrowind with Tribunal and Bloodmoon, and matching game files. TES3MP checks the files when someone joins." },
      { q: "Can we use mods?", a: "The server expects the standard game files. A plug-in that changes them would have to match for everyone, so big mod lists are better kept for solo play." },
      { q: "Is this the same as playing OpenMW?", a: "TES3MP is based on OpenMW and adds the multiplayer. Regular OpenMW cannot join a TES3MP server." },
    ],
    related: ["veloren", "luanti", "space-station-14", "battlefield-1942-anthology", "medal-of-honor-allied-assault"],
  },
  "medal-of-honor-allied-assault": {
    description: "Medal of Honor: Allied Assault server hosting on OpenMoHAA. Seven deathmatch maps, an enforced player limit and a server that doesn't need an old PC.",
    intro: "The multiplayer half of a 2002 classic, on a server built this decade. OpenMoHAA runs the match, and the War Chest runs on your friends' PCs.",
    heading: "A 2002 shooter on a current server",
    points: [
      { title: "OpenMoHAA under the hood", text: "The server uses the open-source OpenMoHAA engine. You can create it for the original War Chest or for the OpenMoHAA edition, and both are listed as separate options." },
      { title: "Seven maps, one rule", text: "Pick any of the seven stock deathmatch maps to start on. It is free-for-all, every soldier for themselves. Changing the map restarts the match." },
      { title: "The old server list is not needed", text: "GameSpy, which this game used to find servers, closed in 2014. Your server is listed in PlayBound instead, and joining it is a button." },
    ],
    size: "The stock deathmatch maps are tight. Six to ten people keeps one of them busy, and sixteen turns a stairwell into a career. Go to thirty-two only if noise is the point.",
    questions: [
      { q: "Do players need the game?", a: "Yes. Each player needs their own copy of Allied Assault. The hosting plan covers the server and never the game." },
      { q: "Can we play the objective maps?", a: "Not on a rented server today. It runs free-for-all deathmatch on the seven deathmatch maps." },
      { q: "Does the server keep scores between sessions?", a: "No. A match is a match. What is kept is your setup, along with the server's own folder in a restore point." },
    ],
    related: ["battlefield-1942-anthology", "openarena", "quake-ii-enhanced", "xonotic", "unvanquished"],
  },
  "battlefield-1942-anthology": {
    description: "Battlefield 1942 server hosting with 16 maps, Conquest or co-op against bots, and a bot skill you set. Bring the battle back without a spare PC.",
    intro: "Wake Island needs an airfield, a destroyer and enough people to fight over both. If the people are short tonight, the bots will turn up.",
    heading: "Sixteen battles, with or without a full team",
    points: [
      { title: "Every map from the base game", text: "Stalingrad, El Alamein, Midway, Omaha Beach and twelve more. The one you choose stays in play until you change it, so a practice night on Guadalcanal stays on Guadalcanal." },
      { title: "Bots that hold a front", text: "Switch from Conquest to Cooperative and bots take the field, with a skill setting from 1 to 100. Conquest is people only." },
      { title: "A quiet server", text: "It is not announced to the game's public server lists. Your group finds it in PlayBound." },
    ],
    size: "These maps were drawn for armies. Below eight people, Cooperative with bots is far more fun than a long walk to an empty flag. From sixteen up, Conquest starts to feel the way you remember it.",
    questions: [
      { q: "Do the expansions work?", a: "The server runs the base game's maps. The Road to Rome and Secret Weapons maps are not part of the rental." },
      { q: "Is there a saved world to back up?", a: "No. Restore points keep your configuration: the map, the mode, the bots and the player limit." },
      { q: "Does each player need a copy?", a: "Yes. Everyone joining needs Battlefield 1942 installed. PlayBound does not supply the game." },
    ],
    related: ["medal-of-honor-allied-assault", "unvanquished", "xonotic", "openarena", "quake-ii-enhanced"],
  },
  teeworlds: {
    description: "Teeworlds and DDNet server hosting. Deathmatch, team deathmatch or capture the flag, plus score, time and spectator limits that you control.",
    intro: "Sixteen round creatures with grappling hooks, and one of them brought a laser rifle. The server's job is to keep up, and to be there when the rematch is called.",
    heading: "Two very different servers under one name",
    points: [
      { title: "Teeworlds is for fighting", text: "Choose deathmatch, team deathmatch or capture the flag. Then set the score that wins, the minutes on the clock and how many seats are kept for spectators." },
      { title: "DDNet is for climbing", text: "DDNet is the co-operative race version, where the map is the enemy. It is a separate server option with its own maps and room for more people." },
      { title: "Small enough to forget about", text: "Teeworlds is one of the lightest servers we run. It suits the leftover slots on a plan you bought for something bigger." },
    ],
    size: "Six in a deathmatch is lively. Sixteen, the most this server takes, is confetti. DDNet teams move at the speed of their least patient member, so two to four is plenty for a hard map.",
    questions: [
      { q: "Can a Teeworlds player join a DDNet server?", a: "Treat them as two games. PlayBound starts the edition that matches the server, so nobody arrives with the wrong one." },
      { q: "What happens when I change the map?", a: "The server restarts and everybody is dropped, so wait for the end of the round." },
      { q: "Is it listed publicly?", a: "Not in the game's own server browser. On PlayBound you decide whether it is public, private or for friends." },
    ],
    related: ["openarena", "hypersomnia", "supertuxkart", "bombsquad", "hedgewars"],
  },
  "space-station-14": {
    description: "Space Station 14 server hosting for private rounds. Turn the lobby on or off, set a player target and keep character preferences between shifts.",
    intro: "A private station for people who would rather sabotage their friends than strangers. Every shift is a new round, and every round ends in a report nobody believes.",
    heading: "Running a station of your own",
    points: [
      { title: "Lobby or straight to work", text: "Leave the lobby on and the crew picks jobs together before the round. Turn it off and new arrivals are dropped into a shift that is already going wrong." },
      { title: "Off the public hub", text: "The station is not advertised on Space Station 14's hub. Curious strangers do not wander in, and your group finds it in PlayBound." },
      { title: "Preferences survive the shift", text: "Characters, job preferences and server records are stored in the server's database and included in restore points. The station itself is new every round." },
    ],
    size: "Slots set the power reserved and the player target, not a hard door, because this game has no cap we can enforce. A round comes alive at around ten people. With five, expect the captain to be the janitor as well.",
    questions: [
      { q: "Does the station run all night?", a: "Only while someone is aboard. Without an enforceable cap, it stops after 30 empty minutes and gives your slots back." },
      { q: "Can I choose the station map?", a: "No. The game picks a station for each round from the set it ships with." },
      { q: "Do players need an account?", a: "Yes, a free Space Station 14 account. The game itself is free too." },
    ],
    related: ["veloren", "unvanquished", "morrowind", "hypersomnia", "luanti"],
  },
  xonotic: {
    description: "Xonotic server hosting with seven modes, 29 maps, bot fill and live controls. Change the map or the limits while people are still playing.",
    intro: "Arena shooters are decided in milliseconds, so the server should not be one of the players' bedrooms. This one takes orders while the match is running.",
    heading: "Controls that work during the match",
    points: [
      { title: "Seven modes on one server", text: "Deathmatch, team deathmatch, capture the flag, clan arena, freeze tag, last man standing and duel. Switching mode needs a restart, and nearly everything else does not." },
      { title: "Change the map mid-session", text: "Pick from the 29 maps in the panel or set a rotation. Frag and time limits you change now take effect from the next round." },
      { title: "Bots that know when to leave", text: "Set a number and bots fill the arena up to it. When a person joins, a bot steps out, so a two-player evening never feels like two players." },
    ],
    size: "Duel needs two slots and nerve. Four to eight people suits most maps, and capture the flag wants twelve or more. Xonotic asks a lot of a processor even when it is idle, which is why it sits in our top plan.",
    questions: [
      { q: "Why is Xonotic an Extreme game?", a: "It needs more processor time per server than the lighter shooters, and arena movement shows every hiccup. OpenArena is the closest cheaper choice." },
      { q: "Do I need to know console commands?", a: "No. The panel has buttons for the common ones. The live console is there if you already know them." },
      { q: "Can it stay private?", a: "Yes. It is kept off Xonotic's public list, and PlayBound shows it only to the people you allow." },
    ],
    related: ["openarena", "quake-ii-enhanced", "unvanquished", "teeworlds", "hypersomnia"],
  },
  openarena: {
    description: "OpenArena server hosting with bots, seven modes and more than 70 maps. Swap maps, kick players and change limits live from the panel.",
    intro: "The free descendant of Quake III, on a server that answers while you are still in the air. Bots keep the arena warm until the humans arrive.",
    heading: "An arena you can run from inside the match",
    points: [
      { title: "Over 70 maps, in any order", text: "Change the map live or line up a rotation from the arenas that ship with OpenArena, from tiny tourney rooms to full capture-the-flag bases." },
      { title: "Rules you can change on the spot", text: "Frag limit, time limit and friendly fire change while people are playing. A new mode, such as Elimination or Domination, arrives with the next round." },
      { title: "Bots that make room", text: "Tell the server how many players you want, and bots cover the difference. They leave one at a time as friends join." },
    ],
    size: "Sixteen is the most this server takes, and OpenArena is great with far fewer. Two people in a tourney map, or six with a couple of bots, is a full evening.",
    questions: [
      { q: "Can Quake III players join?", a: "No. OpenArena uses its own game data and protocol. It is a free download, so nobody has to go looking for a disc." },
      { q: "Is there anything to save?", a: "Not much. An arena match leaves no world behind. Restore points keep the server's folder and your setup." },
      { q: "How does it compare with Xonotic?", a: "OpenArena feels like 1999 and asks for less hardware, so it is on a cheaper plan. Xonotic is faster, prettier and hungrier." },
    ],
    related: ["quake-ii-enhanced", "xonotic", "teeworlds", "unvanquished", "medal-of-honor-allied-assault"],
  },
  veloren: {
    description: "Veloren server hosting for a private voxel RPG world. Characters stay on the server, the player limit is enforced and restore points cover the lot.",
    intro: "A mountain range with your name on the server. Veloren generates a whole country of towns, caves and unreasonable cliffs, and your group gets it to itself.",
    heading: "A private world to climb",
    points: [
      { title: "Your characters stay with the server", text: "Levels, gear and pets are saved on the server's side. They come back when it restarts, and a restore point includes them." },
      { title: "The first start takes its time", text: "Veloren works out its civilisations before anyone can log in, and that takes a few minutes. It is history being written, so let it finish." },
      { title: "A clean shutdown", text: "When you stop the server, it is given time to save and close by itself. Nobody loses the last ten minutes of a dungeon to a pulled plug." },
    ],
    size: "Dungeons are friendliest with three to five people. The world is large enough to lose twenty in. Veloren is among the hungrier servers we run, which is why it needs the Extreme plan even for a small group.",
    questions: [
      { q: "Can I bring my character from the public server?", a: "No. Characters belong to the server where they were made. A private world is a fresh start for everybody." },
      { q: "Is there an account?", a: "Yes. Players sign in with a free Veloren account, and the server checks it when they join." },
      { q: "Which version does it run?", a: "The weekly build. Veloren moves quickly and client and server have to match, so everyone should be up to date before a session." },
    ],
    related: ["luanti", "morrowind", "space-station-14", "factorio", "mindustry"],
  },
  supertuxkart: {
    description: "SuperTuxKart server hosting for up to eight drivers. Choose races, time trials, soccer or capture the flag, and set the difficulty for the grid.",
    intro: "A race lobby with a permanent address. Eight karts, one penguin, and a server that has no stake in who gets the bowling ball.",
    heading: "More than laps",
    points: [
      { title: "Seven ways to play", text: "Race, time trial and grand prix are the obvious ones. Soccer, free for all and capture the flag are the ones that end friendships." },
      { title: "Difficulty for the whole grid", text: "Set Novice, Intermediate, Expert or SuperTux on the server and everybody drives at that speed. Changing it restarts the lobby." },
      { title: "The drivers pick the track", text: "Karts and tracks are chosen in the game before each race. The server keeps the lobby open and the timing fair." },
    ],
    size: "Eight drivers is the limit here, and it is on purpose. The game's own server notes warn that it struggles past that, and a kart race that stutters is just a queue.",
    questions: [
      { q: "Why does a kart racer need the Extreme plan?", a: "Its server keeps a processor busy even with nobody racing. We measured it, and it belongs with the heavy games despite looking like it doesn't." },
      { q: "Can two people share a screen and join online?", a: "The slots count drivers on the server. If you all sit in one room, you don't need a server at all." },
      { q: "Does everyone need the same version?", a: "Yes, the server and the players should be on the same release." },
    ],
    related: ["bombsquad", "teeworlds", "hedgewars", "openarena", "hypersomnia"],
    read: { href: "/collections/best-couch-coop", label: "Playing in one room? See the couch co-op picks" },
  },
  bombsquad: {
    description: "BombSquad server hosting for a private party of up to eight. Team mini-games, short rounds and a server on the cheapest plan that is always open.",
    intro: "Eight people, one small platform and a great many bombs. The game was made for a sofa, and a server is what you do when the sofa is in four different cities.",
    heading: "The party stays open",
    points: [
      { title: "Teams from the first round", text: "The server runs a teams session and moves on to the next mini-game by itself. Nobody has to be the host who picks, and nobody can sulk in the menu." },
      { title: "Private by default", text: "It is left out of BombSquad's public party list. People come in through PlayBound, so the only strangers are the ones you invited." },
      { title: "No tutorial, no waiting", text: "The introduction is switched off. The server goes straight to the part where someone is thrown off the map." },
    ],
    size: "Eight is the limit, and it is the right number. Four people make two pairs with a grudge. Three is awkward, as three usually is.",
    questions: [
      { q: "Can people play from their phones?", a: "BombSquad runs on Android as well as on computers. A phone needs a version that matches the server's." },
      { q: "Is anything saved between sessions?", a: "Your configuration is. There is no world or campaign on a BombSquad server, so there is nothing else to lose." },
      { q: "Can I choose the mini-games?", a: "Not from the control panel. The server plays the game's standard team playlist." },
    ],
    related: ["supertuxkart", "teeworlds", "hedgewars", "hypersomnia", "openarena"],
    read: { href: "/collections/best-couch-coop", label: "Playing in one room? See the couch co-op picks" },
  },
  "quake-ii-enhanced": {
    description: "Quake II server hosting for the original 1997 multiplayer. All eight deathmatch maps, live map changes and rotations, and limits you can set mid-game.",
    intro: "This server speaks the original Quake II. The Edge, The Frag Pipe and Warehouse, at the speed you remember, with a panel that did not exist in 1997.",
    heading: "The original game, with modern controls",
    points: [
      { title: "All eight deathmatch maps", text: "From The Edge to Warehouse. Jump to one while people are playing, or build a rotation and let the server work through it." },
      { title: "Limits you can change live", text: "Move the frag limit when the match gets one-sided, or give the clock another ten minutes. Neither one kicks anybody out." },
      { title: "It is not the remaster's server", text: "The 2023 remaster and the 1997 game do not play together online. The rental runs Quake II (Original), and PlayBound starts that edition for everyone who joins." },
    ],
    size: "The Edge is a fine duel with two and glorious with six. Sixteen is the ceiling on these maps, and it is a very honest sixteen.",
    questions: [
      { q: "I own Quake II Enhanced. Can I join?", a: "Yes, with the original edition. The Steam and GOG releases of Quake II include the 1997 game beside the remaster." },
      { q: "Is there co-op?", a: "Not on this server. It is deathmatch only." },
      { q: "What is kept when I stop it?", a: "Your setup: the first map, the limits and the slots. Quake II has no world to save between matches." },
    ],
    related: ["openarena", "xonotic", "teeworlds", "medal-of-honor-allied-assault", "unvanquished"],
  },
  freeciv: {
    description: "Freeciv server hosting for long games of empire. The turn waits on the server until everyone has played, so no one's PC has to stay on for weeks.",
    intro: "Six thousand years of history and nobody's laptop in the middle of it. The world waits on the server while your rivals decide whether to trust you.",
    heading: "Made for games that last a month",
    points: [
      { title: "The turn waits for you", text: "A turn ends when every player is done, including the ones who have logged off. Play your moves on your own evening and leave, and the world is still there tomorrow." },
      { title: "The game saves itself", text: "Freeciv writes a save every turn into a folder that belongs to your server. Restore points copy that folder, and the World tab lists the saves by date." },
      { title: "One game per start", text: "The map and rules are made when the server starts and cannot be swapped midway. A restart begins a new history, so leave a long game running." },
    ],
    size: "Slots are nations with a person behind them. Four to six gives you alliances worth betraying. More players makes a better story and a slower turn, because everyone waits for the last one.",
    questions: [
      { q: "Which version do players need?", a: "A Freeciv 3.1 client. The server will not accept one from another series." },
      { q: "Can we play a whole game in one evening?", a: "You can, with a small map and short tempers. An always-on server is really for the other kind." },
      { q: "Is it the same as Civilization?", a: "It grew out of the early Civilization games and is free. The rules are its own by now, and there is nothing to buy." },
    ],
    related: ["battle-for-wesnoth", "0ad", "openttd", "warzone-2100", "hedgewars"],
  },
  "warzone-2100": {
    description: "Warzone 2100 server hosting with tech level, starting bases, power and scavengers set your way. Up to eight commanders, plus spectator seats.",
    intro: "Design a tank, watch it lose, and design a better one. The server holds the map and the rules so the only thing left to blame is your research order.",
    heading: "Set the war before it starts",
    points: [
      { title: "Skip to the good part, or don't", text: "Start at any of three tech levels, with no base, a base or an advanced one, and with low, medium or high power. Those three settings decide whether a match takes twenty minutes or two hours." },
      { title: "Trouble from a third side", text: "Scavengers can be off, on or ultimate. The last one gives everybody something to worry about besides each other." },
      { title: "Seats for people who only watch", text: "Up to ten spectator seats sit beside the playing slots, which makes this a rare strategy server where the knocked-out player can stay for the ending." },
    ],
    size: "Eight commanders is the most a match takes. The map has to suit the number, so choose slots and map together. Two against two is where most groups settle.",
    questions: [
      { q: "Can alliances change during a match?", a: "You choose. Free for all, alliances that can be made and broken, or teams that are locked from the start." },
      { q: "Does the server save battles?", a: "No. Restore points keep the rules and the map you chose. The battle itself is over when it is over." },
      { q: "Is the game free?", a: "Yes. Warzone 2100 was released as open source, campaign included, and it is still being developed." },
    ],
    related: ["openra", "0ad", "mindustry", "freeciv", "battle-for-wesnoth"],
  },
  hedgewars: {
    description: "Hedgewars server hosting: a private lobby for turn-based artillery. Rooms, weapon sets, themes and terrain are chosen in the game by the people playing.",
    intro: "Hedgehogs, bazookas and a private lobby to settle it in. The rules of each war are written by whoever opens the room, and regretted by everyone else.",
    heading: "Your own lobby, not just one match",
    points: [
      { title: "The room owner sets the rules", text: "Terrain, theme, weapon set and turn length are picked inside Hedgewars for each match. Next round, let somebody else choose and suffer accordingly." },
      { title: "Away from the public crowd", text: "The official server is open to the world. This one is just your group, so there is no scrolling past strangers to find your friends." },
      { title: "Barely uses anything", text: "Turn-based artillery is gentle on a server. It is an easy second game to keep beside a bigger one on the same plan." },
    ],
    size: "Up to eight hedgehog teams fit in a match, and turns take time. With eight people you wait for seven of them. Three or four keeps everybody at the screen.",
    questions: [
      { q: "Is there a match to resume after a restart?", a: "No. The server is the lobby. Matches happen in rooms, and a restart closes them." },
      { q: "Can I choose the map in the PlayBound panel?", a: "No, and it wouldn't help. Hedgewars asks the room owner, in the room, every time." },
      { q: "How is this different from Worms?", a: "It is the same idea with hedgehogs, and it is free and open source, so nobody is left out for lack of a copy." },
    ],
    related: ["battle-for-wesnoth", "teeworlds", "bombsquad", "supertuxkart", "freeciv"],
  },
  "battle-for-wesnoth": {
    description: "Battle for Wesnoth server hosting: a private 1.18 lobby for your group. Any 1.18 client can join, and scenarios are chosen in the lobby.",
    intro: "A quiet lobby for people who take hexes seriously. Nobody's connection hosts the match, and nobody can blame theirs for the 30% swing that missed.",
    heading: "What a private Wesnoth lobby gives you",
    points: [
      { title: "Any 1.18 player gets in", text: "A stock Wesnoth server only accepts its own exact version. Ours is set to take every 1.18 release, so one friend with an older patch does not end the evening." },
      { title: "Scenarios are picked inside", text: "The server is a lobby. Whoever creates the game chooses the map, the era and the sides, and the next game can be something else entirely." },
      { title: "It sleeps when you do", text: "Wesnoth's lobby has no player cap we can enforce, so it stops after 30 empty minutes. It is one of the few exceptions to our always-on servers." },
    ],
    size: "Slots reserve capacity here, and the scenario decides how many people play. Most maps are for two to four. The smallest plan covers them, since a turn-based lobby spends its time waiting for someone to think.",
    questions: [
      { q: "Can we save a long match?", a: "Yes, in the game. Wesnoth lets the host save and reload a multiplayer game, and that save stays on that player's computer." },
      { q: "Will add-on eras and maps work?", a: "If everybody in the match has the same add-on. The lobby passes the game along and does not need it installed." },
      { q: "What do restore points cover?", a: "The server's own folder and settings. The matches themselves are saved by the players." },
    ],
    related: ["freeciv", "hedgewars", "0ad", "warzone-2100", "openra"],
  },
  hypersomnia: {
    description: "Hypersomnia server hosting for private bomb-defusal rounds from above. Up to 16 players, casual rules and an enforced limit, in a tiny download.",
    intro: "Counter-Strike's oldest argument, seen from the ceiling. Plant, defuse, buy badly, repeat, on a server where every face is one you know.",
    heading: "A casual server on purpose",
    points: [
      { title: "No ranked rules", text: "Ranked Hypersomnia freezes a match when somebody drops and forces overtime. Your server runs casual, so people can leave to answer the door without holding nine others hostage." },
      { title: "Opens on de_cyberaqua", text: "The server starts on an arena that comes with the game. Nobody sits through a map download before the first round." },
      { title: "It updates when we say so", text: "A Hypersomnia server can be set to restart itself at night to update. Yours isn't. Updates are handled between sessions, and not in the middle of a clutch." },
    ],
    size: "Five against five is the shape of the game, so ten slots is the natural size. Sixteen is the limit. Two against two works better than you would think, because the view from above makes flanking a real plan.",
    questions: [
      { q: "Can people join from a browser?", a: "PlayBound uses the desktop version for rented servers, because it has to match the server. The download is small." },
      { q: "Can I add community maps?", a: "Not to a rented server at the moment. Downloading every community arena would delay the start, so it is left off." },
      { q: "Is it free?", a: "Yes, free and open source. The plan pays for the server and never for the players." },
    ],
    related: ["openarena", "teeworlds", "xonotic", "unvanquished", "bombsquad"],
  },
  unvanquished: {
    description: "Unvanquished server hosting: humans against aliens on five maps, with bots that keep both teams full. Built for groups too small for a public server.",
    intro: "Half of you build a base. The other half are the reason it needs walls. The server supplies the map, the bots and somewhere for it all to go wrong.",
    heading: "Both sides, always full enough",
    points: [
      { title: "Bots on both teams", text: "Choose how many players a match should have, and bots are shared between humans and aliens. Each person who joins takes a bot's place, and it returns when they leave." },
      { title: "Five maps to start on", text: "Platform 23, Station 15, Vega, Parpax and Chasm, all part of the game. Changing the map restarts the match for everyone." },
      { title: "Every server stands alone", text: "Run two and they do not share state, so a practice server can sit beside the real one without either knowing about the other." },
    ],
    size: "Six people and a handful of bots makes a proper match. Team games get better toward sixteen, when someone can afford to be the builder. It is a heavy server for its age, so it needs the Extreme plan.",
    questions: [
      { q: "Is it hard for new players?", a: "The alien side is, for about an hour. Playing with friends and bots is the kindest way to learn it." },
      { q: "Are maps or bases saved?", a: "No. Bases last as long as the match. Restore points keep the server's folder and your settings." },
      { q: "What does it cost to play?", a: "Nothing. Unvanquished is free and open source, and friends do not need a subscription to join you." },
    ],
    related: ["xonotic", "openarena", "space-station-14", "battlefield-1942-anthology", "hypersomnia"],
  },
};

export type PlanCopy = {
  title: string;
  description: string;
  h1: string;
  intro: string;
  heading: string;
  points: { title: string; text: string }[];
  /** Heading above the live list of what this plan runs that the one below does not. */
  addsHeading: string;
  addsText: string;
  questions: { q: string; a: string }[];
};

export const PLAN_COPY: Record<HostingTierKey, PlanCopy> = {
  basic: {
    title: "Basic Game Server Hosting",
    description: "PlayBound Basic is our cheapest dedicated server plan: one pool of player slots for sandboxes, strategy, party games and classic shooters.",
    h1: "PlayBound Basic hosting",
    intro: "The plan for games that were written to run on almost anything. Most groups start here, and a good number of them never need to leave.",
    heading: "Who Basic is for",
    points: [
      { title: "One group with too many favourites", text: "Basic is a pool of player slots and not a single game server. Factory on Friday, artillery on Saturday, and the same slots pay for both." },
      { title: "Worlds that should still be there", text: "The sandbox and building games on this plan stay up when you log off. Your shared world stops depending on one person's PC and their electricity bill." },
      { title: "Old games that deserve a home", text: "Classic shooters and strategy games ask very little of a modern server. They run on Basic with slots to spare." },
    ],
    addsHeading: "Where people start on Basic",
    addsText: "Each of these has its own page, with what the server saves, what you can change and how many slots make sense.",
    questions: [
      { q: "What is the catch?", a: "Weight. Games that keep a processor busy or fill a lot of memory live on Pro and Extreme, because on Basic they would run badly. If your game is on this page, it is not a cut-down version." },
      { q: "Is one large server better than two small ones?", a: "It is up to you. You can run one server for every eight slots, rounded up, and split your slots between them however you like." },
      { q: "What if we outgrow it?", a: "Everything on Basic is also on Pro and Extreme, so moving up never costs you a game." },
      { q: "What does Crew do?", a: "Crew lets you bring more friends into a full party using available community slots. You and your admins share it across one party at a time. Your dedicated server keeps its full capacity." },
    ],
  },
  pro: {
    title: "Pro Game Server Hosting",
    description: "PlayBound Pro runs everything in Basic plus the heavier games: OpenRA and its mods, Space Station 14, Counter-Strike 2, Unturned and more.",
    h1: "PlayBound Pro hosting",
    intro: "For the games that load a whole simulation before anybody has said hello. Pro sets aside more memory and processor for each slot, and still runs everything on Basic.",
    heading: "When Pro is the right plan",
    points: [
      { title: "Strategy with a lot of moving parts", text: "OpenRA and its big mods track every unit for every player. A late game with full armies is a real load, and Pro is sized for that moment and not for the quiet start." },
      { title: "Stations, colonies and survivors", text: "Games that simulate power grids, hunger or a crew of forty run warm even when little is happening. They get the room here." },
      { title: "Shooters with a current engine", text: "Newer competitive games need steadier processor time than the classics on Basic. If one of them is your main game, start with Pro." },
    ],
    addsHeading: "What Pro adds to Basic",
    addsText: "These are the server options you get on Pro and not on Basic, read from the plans as they are today.",
    questions: [
      { q: "Will Basic games run better on Pro?", a: "They have more headroom, but most of them never use what Basic gives them. Choose Pro for the games it adds." },
      { q: "Can I mix light and heavy games?", a: "Yes. A slot costs the same whichever game it runs, so a small party game can use what is left beside a strategy server." },
      { q: "Which Pro servers stop when they are empty?", a: "The ones whose player count we cannot enforce, such as OpenRA and Space Station 14. They stop after 30 empty minutes. The rest stay up until you stop them." },
      { q: "Should I go straight to Extreme?", a: "Only if a game you play is on that page and not on this one. Otherwise the money is better spent on more Pro slots." },
    ],
  },
  extreme: {
    title: "Extreme Game Server Hosting",
    description: "PlayBound Extreme is dedicated hosting for the hungriest games, with every Basic and Pro game included and your data kept longer if you cancel.",
    h1: "PlayBound Extreme hosting",
    intro: "The whole catalog on one plan. Extreme is here for the few games that take a processor core and keep it, whether or not anybody is winning.",
    heading: "What earns a place on Extreme",
    points: [
      { title: "Measured, not guessed", text: "We put games here after watching what their servers use. That is why a kart racer sits beside a voxel RPG: both keep a processor busy with nobody online." },
      { title: "Fast games that show every stutter", text: "Arena shooters and large team battles are where a slow server is felt first. This plan reserves the most processor and memory behind every slot." },
      { title: "Nothing left out", text: "Every game on Basic and Pro is included. A group that never agrees on a game can stop asking which plan it is on." },
    ],
    addsHeading: "What Extreme adds to Pro",
    addsText: "These are the server options you get only on Extreme, read from the plans as they are today.",
    questions: [
      { q: "Is Extreme just more players?", a: "No. The slot sizes are the same as on the other plans. What changes is the power behind each slot, and the games that power makes possible." },
      { q: "How long is my data kept if I cancel?", a: "Longer than on the other plans. The exact number of days is listed beside the prices on this page." },
      { q: "Do I need Extreme for a small group?", a: "If your game is one of those listed above, yes, even with four people. The game sets the plan, and the group sets the slots." },
      { q: "Can we share the cost?", a: "One person holds the subscription, and can name up to three admins to help run the servers. Friends who only play never need a plan." },
    ],
  },
};
