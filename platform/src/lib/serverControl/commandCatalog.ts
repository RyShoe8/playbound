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
  ],
  "rcon-quake3": [
    { id: "cmdlist", label: "Game command list", description: "Ask this Quake-family server for its console command names. Use PlayBound's Maps, Players, and Settings tabs for explained management actions.", command: "cmdlist" },
    { id: "serverinfo", label: "Server information", description: "Show the server's public information variables.", command: "serverinfo" },
    { id: "say", label: "Server announcement", description: "Send a message to everyone in the game.", command: "say", input: { label: "Message", placeholder: "Your announcement", maxLength: 140 } },
    { id: "dumpuser", label: "Player details", description: "Show a connected player's user information by client number.", command: "dumpuser", input: { label: "Client number", placeholder: "0", maxLength: 3 } },
  ],
  "rcon-darkplaces": [
    { id: "sv_status", label: "Detailed status", description: "Show extended player and server status.", command: "sv_status" },
    { id: "say", label: "Server announcement", description: "Send a message to everyone in the game.", command: "say", input: { label: "Message", placeholder: "Your announcement", maxLength: 140 } },
  ],
  "rcon-source": [
    { id: "stats", label: "Server performance", description: "Show server tick and network statistics.", command: "stats" },
    { id: "version", label: "Server version", description: "Show the running engine build.", command: "version" },
    { id: "status", label: "Server status", description: "Show the current map and connected players.", command: "status" },
    { id: "say", label: "Server announcement", description: "Send a message to everyone in the game.", command: "say", input: { label: "Message", placeholder: "Your announcement", maxLength: 140 } },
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
  ],
};

export function serverCommandChoices(channel?: ControlChannel): ServerCommandChoice[] {
  if (!channel) return [];
  return [...common(channel), ...(byChannel[channel] || [])].filter(choice => !consoleCommandProblem(choice.command, channel));
}

export function resolveServerCommand(channel: ControlChannel | undefined, id: unknown, argument: unknown): string {
  const choice = serverCommandChoices(channel).find(item => item.id === id);
  if (!choice) throw new Error("This game does not offer that command.");
  if (!choice.input) return choice.command;
  if (typeof argument !== "string" || !argument.trim() || argument.length > choice.input.maxLength) throw new Error(`Enter ${choice.input.label.toLowerCase()} (up to ${choice.input.maxLength} characters).`);
  const value = argument.trim();
  if (/[;\r\n"\\\x00-\x1f\x7f]/.test(value)) throw new Error("That value contains unsupported command characters.");
  if (choice.id === "dumpuser" && !/^\d{1,3}$/.test(value)) throw new Error("Enter a client number.");
  return `${choice.command} ${value}`;
}
