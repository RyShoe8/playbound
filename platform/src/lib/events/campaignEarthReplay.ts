// OpenE2140/OpenRA, tag opene2140-engine-20261029. The server closes the
// recording with a v1 ReplayMetadata block. See FileFormats/ReplayMetadata.cs,
// GameInformation.Serialize and Server.SetPlayerDefeat. No client strings,
// network identifiers or local paths should appear in the result.
function metadata(bytes: Uint8Array) {
  if (bytes.length < 22) throw Error("Missing replay");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = view.getInt32(bytes.length - 8, true) - 4;
  const start = bytes.length - size - 20;
  if (size < 1 || size > 102400 || start < 1 ||
      view.getInt32(bytes.length - 4, true) !== -2 ||
      view.getInt32(start, true) !== -1 ||
      view.getInt32(start + 4, true) !== 1 ||
      view.getInt32(start + 8, true) !== size) throw Error("Invalid OpenRA replay footer");
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start + 12, bytes.length - 8));
}

// Accept the narrow, flat subset emitted for a fixed skirmish map. Never
// merge MiniYaml sections or guess how to interpret generated maps.
function sections(text: string) {
  const rows: Map<string, string>[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (!line.startsWith("\t")) {
      const expected = rows.length ? "Player@" + (rows.length - 1) + ":" : "Root:";
      if (line.trimEnd() !== expected || rows.length >= 129) throw Error("Unexpected replay section");
      rows.push(new Map());
      continue;
    }
    const field = /^\t([a-zA-Z0-9_]+):(?: (.*))?$/.exec(line);
    const row = rows.at(-1);
    if (!row || !field || row.has(field[1])) throw Error("Invalid metadata field");
    row.set(field[1], field[2] ?? "");
  }
  return rows;
}

function index(value?: string) {
  if (!value || !/^(0|[1-9]\d{0,8})$/.test(value)) throw Error("Missing or invalid slot");
  return Number(value);
}

export function inspectEarthReplay(bytes: Uint8Array) {
  const [root, ...players] = sections(metadata(bytes));
  if (root?.get("Mod") !== "e2140" || !root.get("Version")?.trim() || !root.get("MapUid")?.trim() ||
      players.length < 2) throw Error("Expected an OpenE2140 multiplayer game");
  const clients = new Set<number>();
  const sides = new Set<string>();
  const winners = new Set<string>();
  let won = 0;
  for (const p of players) {
    if (p.get("IsHuman") !== "True" || p.get("IsBot") !== "False") throw Error("Expected human players");
    const client = index(p.get("ClientIndex"));
    if (clients.has(client)) throw Error("Repeated player");
    clients.add(client);
    const team = index(p.get("Team"));
    // Team zero is unaffiliated. Two independent players are opponents.
    const side = team === 0 ? "solo-" + client : "team-" + team;
    sides.add(side);
    if (p.get("Outcome") === "Won") {
      winners.add(side);
      won++;
    } else if (p.get("Outcome") !== "Lost") throw Error("Unfinished game");
  }
  if (sides.size < 2 || winners.size !== 1) throw Error("Missing or conflicting winning sides");
  // A defeated ally can share the winner's initial team. Don't award a win
  // to that player or infer the reason for a loss from the footer.
  return { players: players.length, sides: sides.size, won, lost: players.length - won };
}
