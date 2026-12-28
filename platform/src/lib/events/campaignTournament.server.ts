import type { Round } from "./campaignFormats";
import type { Binding } from "./campaignReaders";
import type { LogSegment } from "./campaignLogs";

type Player = { side: string; bot?: boolean; captures: number };

// UT 469 local ngLog (Engine/StatLog.uc and Botpack/CTFGame.uc). Parse a
// complete map, including its starting roster. Never persist names or chat.
export function tournamentScore(body: string) {
  if (!body || body.length > 1024 * 1024 || body.includes("\0")) throw Error("Invalid UT log");
  const fields = new Map<string,string>();
  const roster = new Map<string,Player>();
  const changes = new Map<string,string>();
  const scores = [0,0];
  let last = 0, started = false, ended = false, goal = 0, startTime = 0;
  const rows = body.trimEnd().split(/\r?\n/);
  for (const line of rows) {
    const [stamp, event, ...args] = line.split("\t");
    if (ended || !/^\d{1,6}\.\d{2}$/.test(stamp) || Number(stamp) < last || !event)
      throw Error("Unordered or incomplete UT log");
    last = Number(stamp);
    const [key, value, extra] = args;
    if (["info","game","map"].includes(event)) {
      const name = event + "." + key;
      if (!["info.Log_Standard","info.Log_Version","info.Game_Version","info.Absolute_Time",
        "game.GameClass","game.TeamGame","game.GoalTeamScore","game.GameVersion","map.Name"].includes(name)) continue;
      if (started || fields.has(name) || args.length !== 2 || !value) throw Error("Ambiguous UT header");
      fields.set(name,value);
    } else if (event === "player") {
      if (key === "Disconnect") throw Error("UT player dropped");
      if (key === "Connect") {
        if (started || args.length !== 4 || !/^(0|[1-9]\d{0,4})$/.test(extra) || roster.has(extra) || roster.size >= 16)
          throw Error("UT roster changed");
        roster.set(extra, {side:"", captures:0});
      } else if (key === "Teamchange" || key === "Team" || key === "IsABot") {
        if (started || args.length !== 3) throw Error("UT player changed sides");
        // UT can emit Teamchange just before Connect, including for bots.
        if (key === "Teamchange") {
          if (!/^[01]$/.test(extra) || changes.has(value)) throw Error("Ambiguous UT team");
          changes.set(value, extra);
          continue;
        }
        const player = roster.get(value);
        if (!player) throw Error("Unknown UT player");
        if (key === "Team") {
          if (player.side || !/^[01]$/.test(extra)) throw Error("Invalid UT side");
          player.side = extra;
        } else {
          if (player.bot !== undefined || !/^(True|False)$/.test(extra)) throw Error("Invalid UT player type");
          player.bot = extra === "True";
        }
      }
    } else if (event === "game_start") {
      goal = Number(fields.get("game.GoalTeamScore"));
      if (started || args.length || !Number.isSafeInteger(goal) || goal < 1 || goal > 100 ||
          fields.get("info.Log_Standard") !== "ngLog" || fields.get("info.Log_Version") !== "1.2" ||
          fields.get("info.Game_Version") !== "469" || fields.get("game.GameVersion") !== "469" ||
          fields.get("game.GameClass") !== "Botpack.CTFGame" || fields.get("game.TeamGame") !== "True" ||
          !/^CTF-[a-z0-9_\[\]-]+\.unr$/i.test(fields.get("map.Name") || "") ||
          !/^\d{4}(\.\d\d){5}\.\d{2,3}\.-?\d{1,2}\.\d+$/.test(fields.get("info.Absolute_Time") || ""))
        throw Error("Expected one UT 469 CTF map with a capture limit");
      if (new Set([...roster.values()].map(p => p.side)).size !== 2 ||
          [...roster.values()].some(p => !p.side || p.bot === undefined) ||
          [...changes].some(([id,side]) => roster.get(id)?.side !== side))
        throw Error("Incomplete UT starting teams");
      started = true;
      startTime = last;
    } else if (event === "flag_captured") {
      const player = roster.get(key);
      // The second field identifies the stolen flag, not the scoring team.
      if (!started || args.length !== 2 || !player || value !== String(1-Number(player.side)) ||
          Math.max(...scores) >= goal) throw Error("Invalid UT flag capture");
      scores[Number(player.side)]++;
      player.captures++;
    } else if (event === "game_end") {
      if (!started || last <= startTime || args.length !== 1 ||
          !((key === "teamscorelimit" && Math.max(...scores) === goal) ||
            (key === "timelimit" && Math.max(...scores) < goal && scores[0] !== scores[1])))
        throw Error("UT game ended without a decisive flag score");
      ended = true;
    }
  }
  if (!ended) throw Error("Missing UT game_end");
  return { match:fields.get("info.Absolute_Time")!, map:fields.get("map.Name")!.slice(0,-4),
    scores, roster, winner:scores[0] > scores[1] ? "0" : "1" };
}

export function tournamentRound(b:Binding, segment:LogSegment):Round {
  const result = tournamentScore(segment.body);
  if (result.map !== b.map || result.match !== b.match || b.build !== "469" ||
      result.roster.size !== b.roster.length || segment.connections.size !== b.roster.length)
    throw Error("Unrelated UT log");
  const players = [...result.roster].map(([slot,p]) => {
    const account = segment.connections.get(slot);
    const seat = b.roster.find(person => person.account === account);
    if (p.bot || !seat || seat.bot || seat.side !== p.side) throw Error("Expected linked human UT players");
    return {account:seat.account,side:p.side,bot:false,score:p.captures};
  });
  if (new Set(players.map(p=>p.account)).size !== players.length) throw Error("Reused UT identity");
  const { attempt, match, started, ended, build, map } = segment;
  return {attempt, match, started, ended, build, map, players, result:{kind:"teams",winner:result.winner}};
}
