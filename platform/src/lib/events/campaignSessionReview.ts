import { z } from "zod";

const count = z.number().int().nonnegative().safe();
const score = z.number().int().safe();
const unlinked = z.literal(false);

function single(text:string, prefix:string) {
  if (text.length>2048 || !text.startsWith(prefix) || /[\r\n]/.test(text)) throw Error("Expected one observer line");
  return JSON.parse(text.slice(prefix.length));
}

function inspectTrack(text:string) {
  const id = z.string().min(1).max(128);
  const positive = count.positive();
  const map = z.object({ Uid:id });
  const rank = z.object({ Login:id, PlayerId:positive, Rank:positive, BestTime:positive });
  const events = z.array(z.tuple([id,z.array(z.unknown()).max(3)])).min(6).max(1024).parse(JSON.parse(text));
  const take = (name:string) => {
    const event = events.shift();
    if (event?.[0] !== name) throw Error("Missing or unexpected callback");
    return event[1];
  };
  const [first] = z.tuple([map]).parse(take("ManiaPlanet.BeginMap"));
  z.tuple([]).parse(take("ManiaPlanet.BeginMatch"));
  const times = new Map<string, number>();
  const players = new Map<number, string>();
  while (events.length>2) {
    const [pid,login,ms] = z.tuple([positive,id,positive]).parse(take("TrackMania.PlayerFinish"));
    if (players.has(pid) && players.get(pid)!==login) throw Error("Player switched");
    players.set(pid,login);
    times.set(login,Math.min(ms,times.get(login) ?? ms));
  }
  const [rows] = z.tuple([z.array(rank).min(2).max(255),score]).parse(take("ManiaPlanet.EndMatch"));
  const [last] = z.tuple([map]).parse(take("ManiaPlanet.EndMap"));
  rows.sort((a,b)=>a.Rank-b.Rank);
  if (first.Uid!==last.Uid || players.size!==rows.length || times.size!==rows.length ||
      rows.some((p,i)=>p.Rank!==i+1 || players.get(p.PlayerId)!==p.Login ||
        times.get(p.Login)!==p.BestTime || (i>0 && rows[i-1].BestTime>=p.BestTime)))
    throw Error("Wrong track or unconfirmed classification");
  return {finishers:rows.length, bestMs:rows[0].BestTime};
}

export function inspectSession(game:string, text:string) {
  if (text.length>1024*1024) throw Error("Observation too large");
  switch(game) {
    case "trackmania": return inspectTrack(text);
    case "unreal-tournament-2004": {
      const rows = text.split(/\r?\n/).map(line=>line.split("\t"));
      const [header,start] = rows;
      const last = rows.at(-1)!;
      if (rows.length<3 || rows.length>1003 || header[1]!=="NG" || !/^\d{1,9}(?:\.\d{1,6})?$/.test(header[0]) ||
          !/^CTF-[a-z0-9_.+-]+$/i.test(header[4]) || !/^xGame\.xCTFGame$/i.test(header[7]) ||
          start[1]!=="SG" || last[1]!=="EG" ||
          !/^(TimeLimit|TeamScoreLimit|GoalScoreLimit|Draw)$/i.test(last[2]))
        throw Error("Expected a complete UT2004 CTF match");
      const flags = [0,0];
      let previous = Number(header[0]);
      for (const row of rows.slice(1)) {
        if (!/^\d{1,9}(?:\.\d{1,6})?$/.test(row[0]) || Number(row[0])<previous)
          throw Error("Bad match time");
        previous = Number(row[0]);
        if (row===start || row===last) continue;
        if (row[1]!=="T" || !/^[01]$/.test(row[2]) || !/^1(?:\.0+)?$/.test(row[3]) ||
            !/^flag_cap$/i.test(row[4])) throw Error("Unexpected team event");
        flags[Number(row[2])]++;
      }
      if (Number(last[0])<=Number(start[0]) || /^draw$/i.test(last[2])!==(flags[0]===flags[1]))
        throw Error("Check the final score");
      return {flags};
    }
    case "ysoccer": {
      const team = z.object({goals:count.max(999)});
      const trace = z.array(z.union([
        z.object({stateId:z.string().regex(/^[A-Z_]{2,64}$/)}).strict(),
        z.object({stats:z.tuple([team,team])}).strict(),
      ])).min(4).max(4096).parse(JSON.parse(text));
      const states = trace.flatMap(e=>"stateId" in e ? [e.stateId] : []);
      if (!("stateId" in trace[0]) || !("stateId" in trace[trace.length-1]) ||
          states[0]!=="INTRO" || states.at(-1)!=="END" || states.slice(1,-1).some(s=>s==="INTRO" || s==="END") ||
          !states.includes("FULL_TIME_STOP")) throw Error("Expected a closed fixture");
      let goals:number[]|undefined;
      for (const event of trace) if ("stats" in event) {
        if (goals && event.stats.some((p,i)=>p.goals<goals![i])) throw Error("Fixture restarted");
        goals = event.stats.map(t=>t.goals);
      }
      if (!goals) throw Error("Missing team stats");
      return {goals, shootout:states.some(s=>s.startsWith("PENALTIES"))};
    }
    case "hedgewars": {
      const result = /^PB_CLAN_REVIEW clan=(-1|[0-7])\r?\nPB_CLAN_REVIEW clan=(-1|[0-7])$/.exec(text);
      if (!result || result[1]!==result[2]) throw Error("Expected two agreeing clan reports");
      return {winningClan:result[1]==="-1"?null:Number(result[1])};
    }
    case "medal-of-honor-allied-assault": {
      const outcome = z.enum(["Axis win!","Allies win!","It's a draw!"]).parse(text);
      return {roundMessage:outcome};
    }
    case "counter-strike-2": {
      const shape = z.object({playersPerTeam:z.union([z.literal(2),z.literal(5)]),rounds:count.min(1).max(256),
        accountsVerified:unlinked});
      const data = z.discriminatedUnion("interrupted", [
        shape.extend({interrupted:z.literal(true)}).strict(),
        shape.extend({interrupted:z.literal(false), scores:z.tuple([count,count]), sideSwitches:count}).strict(),
      ]).parse(single(text,"PB_CS2_REVIEW "));
      if (!data.interrupted && (data.scores[0]+data.scores[1]!==data.rounds || data.sideSwitches>=data.rounds))
        throw Error("Inconsistent final rounds");
      return data;
    }
    case "assaultcube": {
      const lines = text.split(/\r?\n/);
      const closed = /^Game status: (?:ctf|capture the flag) on [\w./-]{1,128}, game finished, [\w -]+, (\d{1,3}) clients(?:, .*)?$/i.exec(lines[0]);
      if (!closed || lines.length!==3) throw Error("Expected a closed CTF report");
      const totals = ["CLA","RVSF"].map((side,index)=>{
        const row = /^Team +(\w+): *(\d{1,3}) players, *(-?\d{1,6}) frags, *(\d{1,6}) flags$/.exec(lines[index+1]);
        if (!row || row[1]!==side || !Number(row[2])) throw Error("Invalid team total");
        return {players:Number(row[2]),flags:Number(row[4])};
      });
      if (totals[0].players+totals[1].players!==Number(closed[1])) throw Error("Review roster changes");
      return {totals};
    }
    case "openttd": {
      const row = /^PB_GOAL_REVIEW goal=(\d+) from=(\d+) to=(\d+)$/.exec(text);
      if (!row) throw Error("Missing goal transition");
      const [goal,start,end] = row.slice(1).map(v=>count.parse(Number(v)));
      if (start>end) throw Error("Out of order");
      return {goal,completed:true};
    }
    case "bombsquad": {
      const result = z.object({scores:z.tuple([score,score]),lower:z.boolean(),
        winner:count.max(1).nullable(),accountsVerified:unlinked}).strict().parse(single(text,"PB_BALLISTICA_REVIEW "));
      const [a,b] = result.scores;
      if (result.winner !== (a===b ? null : (a<b)===result.lower ? 0 : 1)) throw Error("Conflicting team result");
      return result;
    }
    case "re-volt-rvgl":
    case "morrowind":
    case "barotrauma":
    case "battlefield-1942-anthology": {
      const record = single(text,"PB_SAVE_REVIEW ");
      const base = z.object({game:z.literal(game),accountsVerified:unlinked});
      if (game==="re-volt-rvgl") return base.extend({finishers:count.min(2).max(64),
        allClassified:z.literal(true)}).strict().parse(record);
      if (game==="morrowind") return base.extend({quest:z.literal("a1_1_findspymaster"),
        milestone:z.literal(14),personalCredit:z.literal(false)}).strict().parse(record);
      if (game==="barotrauma") return base.extend({departure:count,arrival:count,firstCrossing:z.literal(true)})
        .strict().refine(x=>x.departure!==x.arrival).parse(record);
      return base.extend({tickets:z.tuple([count,count]),leadingTeam:count.min(1).max(2)})
        .strict().refine(x=>x.tickets[x.leadingTeam-1]>x.tickets[2-x.leadingTeam]).parse(record);
    }
  }
}
