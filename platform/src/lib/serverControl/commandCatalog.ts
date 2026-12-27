import { consoleCommandProblem } from "./rcon";
import type { ControlChannel } from "./settings";

export type ServerCommandChoice = {
  id: string;
  label: string;
  description: string;
  command: string;
  input?: { label: string; placeholder: string; maxLength: number };
};

const common = (channel: ControlChannel): ServerCommandChoice[] => channel === "console-rimworld" ? [
  { id: "help", label: "Command help", description: "List commands supported by this RimWorld Together server.", command: "help" },
  { id: "list", label: "Online players", description: "Show players connected right now.", command: "list" },
  { id: "deeplist", label: "All accounts", description: "Show registered player accounts, including offline players.", command: "deeplist" },
  { id: "getversion", label: "Server version", description: "Show the server's version.", command: "getversion" },
  { id: "modlist", label: "Installed mods", description: "List mods active on the server.", command: "modlist" },
  { id: "banlist", label: "Ban list", description: "List banned players and addresses.", command: "banlist" },
  { id: "eventlist", label: "Available events", description: "List storyteller events the server can trigger.", command: "eventlist" },
  { id: "backup", label: "Back up world", description: "Create a server world backup now.", command: "backup" },
] : [
  { id: "status", label: "Server status", description: "Show the current map and connected players.", command: "status" },
];

const byChannel: Partial<Record<ControlChannel, ServerCommandChoice[]>> = {
  "rcon-quake2": [
    { id: "cmdlist", label: "Game command list", description: "Ask Quake II to list the console commands available in its running build. PlayBound's Maps, Players, and Settings tabs explain the common management actions.", command: "cmdlist" },
    { id: "serverinfo", label: "Server information", description: "Show the server information visible to players.", command: "serverinfo" },
    { id: "dumpuser", label: "Player details", description: "Show a connected player's user information by client number.", command: "dumpuser", input: { label: "Client number", placeholder: "0", maxLength: 3 } },
    { id: "say", label: "Server announcement", description: "Send a message to everyone in the game.", command: "say", input: { label: "Message", placeholder: "Your announcement", maxLength: 140 } },
    { id: "ip-bans", label: "Players: IP ban list", description: "Show addresses blocked by the Quake II game module. PlayBound's Players tab manages bans.", command: "sv listip" },
    { id: "mode-deathmatch", label: "Match: Deathmatch mode", description: "Show whether deathmatch is enabled in this hosted server.", command: "deathmatch" },
    { id: "mode-coop", label: "Match: Co-op mode", description: "Show whether cooperative mode is enabled.", command: "coop" },
    { id: "dmflags", label: "Match: Rule flags", description: "Show the current Quake II deathmatch rule bitmask.", command: "dmflags" },
    { id: "fraglimit", label: "Match: Frag limit", description: "Show the number of frags needed to win; zero means no frag limit.", command: "fraglimit" },
    { id: "timelimit", label: "Match: Time limit", description: "Show the time limit in minutes; zero means no time limit.", command: "timelimit" },
  ],
  "rcon-quake3": [
    { id: "cmdlist", label: "Game command list", description: "Ask this Quake-family server for its console command names. Use PlayBound's Maps, Players, and Settings tabs for explained management actions.", command: "cmdlist" },
    { id: "serverinfo", label: "Server information", description: "Show the server's public information variables.", command: "serverinfo" },
    { id: "say", label: "Server announcement", description: "Send a message to everyone in the game.", command: "say", input: { label: "Message", placeholder: "Your announcement", maxLength: 140 } },
    { id: "dumpuser", label: "Player details", description: "Show a connected player's user information by client number.", command: "dumpuser", input: { label: "Client number", placeholder: "0", maxLength: 3 } },
    { id: "gametype", label: "Match: Game mode", description: "Show the active game mode number. Change it from Settings so PlayBound can track it.", command: "g_gametype" },
    { id: "friendly-fire", label: "Match: Friendly fire", description: "Show whether teammates can damage each other.", command: "g_friendlyFire" },
    { id: "timelimit", label: "Match: Time limit", description: "Show the current time limit in minutes.", command: "timelimit" },
  ],
  "rcon-darkplaces": [
    { id: "say", label: "Server announcement", description: "Send a message to everyone in the game.", command: "say", input: { label: "Message", placeholder: "Your announcement", maxLength: 140 } },
    { id: "teamstatus", label: "Players: Team status", description: "Show the current team assignments and team counts.", command: "sv_cmd teamstatus" },
    { id: "ban-list", label: "Players: Ban list", description: "Show live game bans. PlayBound's Players tab manages its own persistent ban list.", command: "sv_cmd banlist" },
    { id: "map-list", label: "Maps: Configured list", description: "Show the configured map list; an empty value means the game chooses maps automatically. Change maps from the Maps tab.", command: "g_maplist" },
    { id: "bot-count", label: "Match: Bot count", description: "Show the configured bot count. Change it from Settings.", command: "bot_number" },
    { id: "min-players", label: "Match: Minimum players", description: "Show how many player slots the game fills with bots.", command: "minplayers" },
    { id: "sv-command-help", label: "Server: Admin command help", description: "Ask Xonotic to explain its server-admin commands for this running build.", command: "sv_cmd help" },
    { id: "changed-gameplay", label: "Server: Changed gameplay rules", description: "Show gameplay settings changed from their defaults.", command: "sv_cmd cvar_purechanges" },
    { id: "map-options", label: "Maps: Available for mode", description: "List maps supported by the current game mode.", command: "sv_cmd lsmaps" },
    { id: "map-rotation", label: "Maps: Rotation details", description: "Show the full map rotation and voting list.", command: "sv_cmd printmaplist" },
    { id: "mute-list", label: "Players: Mute list", description: "Show the identifiers currently muted by the game server.", command: "g_chatban_list" },
    { id: "mute-player", label: "Players: Mute player", description: "Stop a connected player from using game chat by entity number.", command: "sv_cmd mute", input: { label: "Player number", placeholder: "0", maxLength: 3 } },
    { id: "unmute-player", label: "Players: Unmute player", description: "Restore game chat for a connected player by entity number.", command: "sv_cmd unmute", input: { label: "Player number", placeholder: "0", maxLength: 3 } },
    { id: "vote-ban-list", label: "Players: Voting restrictions", description: "Show players barred from starting votes in the game.", command: "g_voteban_list" },
    { id: "vote-ban-player", label: "Players: Restrict voting", description: "Prevent a connected player from voting by entity number.", command: "sv_cmd voteban", input: { label: "Player number", placeholder: "0", maxLength: 3 } },
    { id: "unvote-ban", label: "Players: Restore voting", description: "Remove a voting restriction by ban ID from Voting restrictions.", command: "sv_cmd unvoteban", input: { label: "Ban ID", placeholder: "0", maxLength: 3 } },
    { id: "all-spectators", label: "Players: Move all to spectators", description: "Move every player to spectator mode. This interrupts the live match.", command: "sv_cmd allspec" },
    { id: "match-stats", label: "Match: Player statistics", description: "Show the game's event-log statistics and scores.", command: "sv_cmd printstats" },
    { id: "match-records", label: "Match: Records", description: "Show records for the current game mode.", command: "sv_cmd records" },
    { id: "match-time", label: "Match: Time", description: "Show the current in-game time and match timer.", command: "sv_cmd time" },
    { id: "coin-toss", label: "Match: Toss a coin", description: "Flip the game's virtual coin and show the result to players.", command: "sv_cmd cointoss" },
    { id: "end-warmup", label: "Match: End warmup", description: "End warmup and start the match now.", command: "sv_cmd allready" },
    { id: "reset-match", label: "Match: Reset match", description: "Soft restart the match without changing teams. This resets the live score.", command: "sv_cmd resetmatch" },
    { id: "shuffle-teams", label: "Match: Shuffle teams", description: "Randomly reassign players between teams. This changes the live match.", command: "sv_cmd shuffleteams" },
    { id: "lock-teams", label: "Players: Lock teams", description: "Prevent players from switching or entering a team until you unlock them.", command: "sv_cmd lockteams" },
    { id: "unlock-teams", label: "Players: Unlock teams", description: "Allow players to enter and switch teams again.", command: "sv_cmd unlockteams" },
    { id: "pause-match", label: "Match: Call timeout", description: "Pause the live match for Xonotic's configured timeout duration.", command: "sv_cmd timeout" },
    { id: "resume-match", label: "Match: Resume timeout", description: "Resume a paused match before its timeout expires.", command: "sv_cmd timein" },
  ],
  "rcon-source": [
    { id: "stats", label: "Server performance", description: "Show server tick and network statistics.", command: "stats" },
    { id: "version", label: "Server version", description: "Show the running engine build.", command: "version" },
    { id: "say", label: "Server announcement", description: "Send a message to everyone in the game.", command: "say", input: { label: "Message", placeholder: "Your announcement", maxLength: 140 } },
    { id: "next-map", label: "Maps: Next map", description: "Show the map scheduled next. Set it from the Maps tab.", command: "nextlevel" },
    { id: "time-limit", label: "Match: Time limit", description: "Show the current map time limit in minutes.", command: "mp_timelimit" },
  ],
  "console-rimworld": [
    { id: "broadcast", label: "Broadcast message", description: "Send an announcement to every connected colony.", command: "broadcast", input: { label: "Message", placeholder: "Your announcement", maxLength: 140 } },
    { id: "chat", label: "Server chat", description: "Send a chat message as the server.", command: "chat", input: { label: "Message", placeholder: "Your message", maxLength: 140 } },
    { id: "forcesave", label: "Save player colony", description: "Save a named player's colony now.", command: "forcesave", input: { label: "Player name", placeholder: "Player name", maxLength: 40 } },
    { id: "backupuser", label: "Back up player colony", description: "Create a backup of a named player's colony.", command: "backupuser", input: { label: "Player name", placeholder: "Player name", maxLength: 40 } },
    { id: "op", label: "Grant in-game admin", description: "Give a player RimWorld Together admin commands. This does not grant PlayBound account access.", command: "op", input: { label: "Player name", placeholder: "Player name", maxLength: 40 } },
    { id: "deop", label: "Remove in-game admin", description: "Remove a player's RimWorld Together admin commands.", command: "deop", input: { label: "Player name", placeholder: "Player name", maxLength: 40 } },
    { id: "ban", label: "Ban account", description: "Prevent a named account from joining. Use the Players tab for connected players.", command: "ban", input: { label: "Player name", placeholder: "Player name", maxLength: 40 } },
    { id: "pardon", label: "Unban account", description: "Remove an account ban by player name.", command: "pardon", input: { label: "Player name", placeholder: "Player name", maxLength: 40 } },
    { id: "event", label: "Trigger event", description: "Trigger a storyteller event. Check Available events for valid names; this changes the live game.", command: "event", input: { label: "Event name", placeholder: "Event from the list", maxLength: 60 } },
    { id: "eventall", label: "Trigger event for everyone", description: "Trigger a storyteller event for every connected colony. Check Available events first.", command: "eventall", input: { label: "Event name", placeholder: "Event from the list", maxLength: 60 } },
    { id: "site-rewards", label: "World: Run site rewards", description: "Make RimWorld Together process pending site rewards now. This changes the live world.", command: "dositerewards" },
    { id: "whitelist", label: "Players: Whitelist", description: "Show accounts on the game's own whitelist. PlayBound's server visibility and password are managed separately.", command: "whitelist" },
  ],
};

/**
 * Commands whose existence and meaning depend on the actual game, not merely
 * the RCON packet format. Keep match-changing actions here instead of sharing
 * them across unrelated Quake or Source games.
 *
 * Primary references: id-Software/Quake-2 server/sv_ccmds.c and 3.16_Changes.txt;
 * etlegacy/etlegacy src/game/g_config.c and src/qcommon/cmd.c;
 * OpenArena/engine README.md; xonotic/xonotic server/server.cfg and
 * xonotic.org/doxygen/qcsrc/sv__cmd_8qc.html; Valve's game server command
 * descriptions; RimWorld-Together's `help` output. Only commands reachable by
 * PlayBound's current control channels belong here.
 */
const byProfile: Record<string, { channel: ControlChannel; choices: ServerCommandChoice[]; exclude?: string[] }> = {
  "wolfenstein-enemy-territory": { channel: "rcon-quake3", choices: [
    { id: "warmup", label: "Match: Warmup time", description: "Show the warmup countdown length in seconds. Change it in Settings.", command: "g_warmup" },
    { id: "restart-map", label: "Match: Restart current map", description: "Immediately restart the current map and reset the live match. Connected players remain on the server.", command: "map_restart 0" },
    { id: "ref-help", label: "Match: Referee help", description: "Show the ET: Legacy referee actions supported by this build.", command: "ref" },
    { id: "ref-pause", label: "Match: Pause", description: "Pause a match in progress. The match stays paused until a referee resumes it.", command: "ref pause" },
    { id: "ref-unpause", label: "Match: Resume", description: "Resume a paused match.", command: "ref unpause" },
    { id: "ref-allready", label: "Match: Start now", description: "Mark all players ready and leave warmup.", command: "ref allready" },
    { id: "ref-lock", label: "Players: Lock teams", description: "Stop players from joining or switching teams until unlocked.", command: "ref lock" },
    { id: "ref-unlock", label: "Players: Unlock teams", description: "Let players join and switch teams again.", command: "ref unlock" },
    { id: "ref-speclock", label: "Players: Lock spectators", description: "Restrict spectators until the referee unlocks them.", command: "ref speclock" },
    { id: "ref-specunlock", label: "Players: Unlock spectators", description: "Remove the spectator lock.", command: "ref specunlock" },
    { id: "ref-putallies", label: "Players: Move to Allies", description: "Move a connected player to the Allies by client number.", command: "ref putallies", input: { label: "Client number", placeholder: "0", maxLength: 3 } },
    { id: "ref-putaxis", label: "Players: Move to Axis", description: "Move a connected player to the Axis by client number.", command: "ref putaxis", input: { label: "Client number", placeholder: "0", maxLength: 3 } },
  ] },
  "star-wars-jedi-knight-ii": { channel:"rcon-quake3",choices:[
    {id:"duel-weapons",label:"Duel weapon restrictions",description:"Check the active duel mask. 65531 means sabers only.",command:"g_duelWeaponDisable"},
    {id:"force",label:"Force restrictions",description:"Check the Force mask. 0 allows all powers and 32767 disables them.",command:"g_forcePowerDisable"},
    {id:"jk2-mode",label:"Current game mode",description:"Read the active Jedi Outcast rule set.",command:"g_gametype"},
    {id:"jk2-score",label:"Frag limit",description:"Show the current frag limit.",command:"fraglimit"},
    {id:"jk2-restart",label:"Restart match",description:"Reset the score on this map.",command:"map_restart 0"},
  ] },
  openarena: { channel: "rcon-quake3", choices: [
    { id: "fraglimit", label: "Match: Frag limit", description: "Show the frag limit; zero means unlimited.", command: "fraglimit" },
    { id: "bot-minplayers", label: "Match: Bot fill", description: "Show how many player slots the game tries to fill with bots. Change this from Settings.", command: "bot_minplayers" },
    { id: "restart-map", label: "Match: Restart current map", description: "Immediately restart the current map and reset scores. Connected players remain on the server.", command: "map_restart 0" },
  ] },
  "team-fortress-2": { channel: "rcon-source", choices: [
    { id: "bot-quota", label: "Match: Bot fill", description: "Show the target number of TF2 bots. Change it from Settings.", command: "tf_bot_quota" },
    { id: "bot-quota-mode", label: "Match: Bot quota mode", description: "Show whether TF2 uses a fixed bot count, fills empty slots, or matches humans with bots.", command: "tf_bot_quota_mode" },
    { id: "auto-balance", label: "Match: Auto balance", description: "Show whether TF2 automatically rebalances uneven teams.", command: "mp_autoteambalance" },
    { id: "win-limit", label: "Match: Win limit", description: "Show the score a team must reach before the server changes map; zero disables it.", command: "mp_winlimit" },
    { id: "stalemate", label: "Match: Stalemates", description: "Show whether TF2's stalemate mode is enabled.", command: "mp_stalemate_enable" },
    { id: "scramble", label: "Match: Scramble teams", description: "Shuffle both teams and restart the match. This interrupts the current round.", command: "mp_scrambleteams" },
    { id: "switch-teams", label: "Match: Switch teams", description: "Swap the teams to the opposite sides and restart the match.", command: "mp_switchteams" },
    { id: "restart-match", label: "Match: Restart match", description: "Restart the match after one second and reset its scores.", command: "mp_restartgame 1" },
    { id: "steam-bans", label: "Players: Game ban list", description: "Show IDs banned in the game engine. PlayBound's Players tab manages PlayBound bans.", command: "listid" },
    { id: "ip-bans", label: "Players: IP ban list", description: "Show IP bans in the game engine.", command: "listip" },
  ] },
  "counter-strike-2": { channel: "rcon-source", exclude: ["stats", "version"], choices: [
    { id: "bot-quota", label: "Match: Bot fill", description: "Show the current bot quota. Change bot fill from Settings.", command: "bot_quota" },
    { id: "round-limit", label: "Match: Round limit", description: "Show the maximum number of rounds for this match.", command: "mp_maxrounds" },
    { id: "round-time", label: "Match: Round time", description: "Show each round's time limit in minutes.", command: "mp_roundtime" },
    { id: "freeze-time", label: "Match: Freeze time", description: "Show how many seconds players wait at the start of each round.", command: "mp_freezetime" },
    { id: "friendly-fire", label: "Match: Friendly fire", description: "Show whether teammates can damage each other.", command: "mp_friendlyfire" },
    { id: "auto-balance", label: "Match: Auto balance", description: "Show whether uneven teams are automatically balanced.", command: "mp_autoteambalance" },
    { id: "start-money", label: "Match: Starting money", description: "Show the amount of money players receive at the beginning of a match.", command: "mp_startmoney" },
    { id: "max-money", label: "Match: Money cap", description: "Show the maximum money a player can carry.", command: "mp_maxmoney" },
    { id: "buy-time", label: "Match: Buy time", description: "Show how many seconds players can buy after a round begins.", command: "mp_buytime" },
    { id: "halftime", label: "Match: Halftime", description: "Show whether the match swaps sides at halftime.", command: "mp_halftime" },
    { id: "restart-match", label: "Match: Restart match", description: "Restart the match after one second and reset its scores.", command: "mp_restartgame 1" },
    { id: "pause-match", label: "Match: Pause match", description: "Pause the match at the next freeze time until someone resumes it.", command: "mp_pause_match" },
    { id: "resume-match", label: "Match: Resume match", description: "Cancel a pending pause or resume a paused match.", command: "mp_unpause_match" },
    { id: "start-warmup", label: "Match: Start warmup", description: "Move the server into warmup. This interrupts the current match.", command: "mp_warmup_start" },
    { id: "end-warmup", label: "Match: End warmup", description: "End warmup and begin the match.", command: "mp_warmup_end" },
  ] },
  "fistful-of-frags": { channel: "rcon-source", exclude: ["next-map"], choices: [
    {id:"mode",label:"Match preset",description:"Check which rules are active on this map.",command:"fof_sv_currentmode"},
    {id:"loadout",label:"Forced weapon list",description:"Read the forced loadout for respawns.",command:"fof_sv_force_weapons_list"},
    {id:"balance",label:"Team balancing",description:"Check whether balancing is allowed.",command:"fof_sv_teambalance_allowed"},
  ] },
  "no-more-room-in-hell": { channel: "rcon-source", exclude: ["next-map"], choices: [
    {id:"difficulty",label:"Difficulty",description:"Read the active difficulty.",command:"sv_difficulty"},
    {id:"wave-limit",label:"Survival wave limit",description:"Check the configured wave cap on a survival map.",command:"sv_wave_max"},
    {id:"wave-delay",label:"Wave cooldown",description:"Check the interval in seconds between waves.",command:"sv_wave_cooldown"},
  ] },
  "counter-strike-source": { channel: "rcon-source", choices: [
    { id: "bot-quota", label: "Match: Bot fill", description: "Show the current bot quota.", command: "bot_quota" },
    { id: "round-time", label: "Match: Round time", description: "Show the round time in minutes.", command: "mp_roundtime" },
    { id: "freeze-time", label: "Match: Freeze time", description: "Show how many seconds players wait at the start of each round.", command: "mp_freezetime" },
    { id: "friendly-fire", label: "Match: Friendly fire", description: "Show whether teammates can damage each other.", command: "mp_friendlyfire" },
    { id: "auto-balance", label: "Match: Auto balance", description: "Show whether uneven teams are automatically balanced.", command: "mp_autoteambalance" },
    { id: "start-money", label: "Match: Starting money", description: "Show the amount of money players receive at the beginning of a match.", command: "mp_startmoney" },
    { id: "buy-time", label: "Match: Buy time", description: "Show how many minutes players can buy after a round begins.", command: "mp_buytime" },
    { id: "win-limit", label: "Match: Win limit", description: "Show the score a team must reach before the server changes map; zero disables it.", command: "mp_winlimit" },
    { id: "restart-match", label: "Match: Restart match", description: "Restart the match after one second and reset its scores.", command: "mp_restartgame 1" },
    { id: "steam-bans", label: "Players: Game ban list", description: "Show IDs banned in the Source engine.", command: "listid" },
    { id: "ip-bans", label: "Players: IP ban list", description: "Show IP bans in the Source engine.", command: "listip" },
  ] },
};

export function serverCommandChoices(channel?: ControlChannel, profileSlug?: string): ServerCommandChoice[] {
  if (!channel) return [];
  if (channel === "console-factorio") return [
    { id: "players", label: "Online players", description: "Ask the running factory how many players are connected.", command: "/players online" },
    { id: "save", label: "Save factory", description: "Write the current factory to its world save.", command: "/server-save" },
  ];
  const profile = profileSlug && byProfile[profileSlug]?.channel === channel ? byProfile[profileSlug] : null;
  return [...common(channel), ...(byChannel[channel] || []), ...(profile?.choices || [])]
    .filter(choice => !profile?.exclude?.includes(choice.id) && !consoleCommandProblem(choice.command, channel))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function resolveServerCommand(channel: ControlChannel | undefined, id: unknown, argument: unknown, profileSlug?: string): string {
  const choice = serverCommandChoices(channel, profileSlug).find(item => item.id === id);
  if (!choice) throw new Error("This game does not offer that command.");
  if (!choice.input) return choice.command;
  if (typeof argument !== "string" || !argument.trim() || argument.length > choice.input.maxLength) throw new Error(`Enter ${choice.input.label.toLowerCase()} (up to ${choice.input.maxLength} characters).`);
  const value = argument.trim();
  if (/[;\r\n"\\\x00-\x1f\x7f]/.test(value)) throw new Error("That value contains unsupported command characters.");
  if (["dumpuser", "ref-putallies", "ref-putaxis", "mute-player", "unmute-player", "vote-ban-player", "unvote-ban"].includes(choice.id) && !/^\d{1,3}$/.test(value)) throw new Error("Enter a player or ban number.");
  return `${choice.command} ${value}`;
}
