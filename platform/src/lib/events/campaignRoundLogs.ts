import { z } from "zod";
import type { Binding } from "./campaignReaders";

// Private log inspection only. Neither format authenticates an attempt or
// proves that an edited excerpt came from a PlayBound host.
function seats(b: Binding) {
  const players = new Map(b.roster.map(p=>[p.id,p]));
  if (players.size < 2 || players.size > 64 || players.size !== b.roster.length ||
      new Set(b.roster.map(p=>p.account)).size !== players.size ||
      new Set(b.roster.map(p=>p.team)).size !== 2 ||
      b.roster.some(p=>!p.account || !p.id || p.bot || !p.team))
    throw Error("Expected two teams of distinct human players");
  return players;
}

function lines(raw: string) {
  const rows=raw.split(/\r?\n/).filter(line=>line.trim());
  if (rows.length>1024 || rows.some(line=>line.length>1024 || /\p{Cc}/u.test(line)))
    throw Error("Invalid round excerpt");
  return rows;
}

// Reborn v0.4.8.14 bf/src/server_stats.cpp omits bots but logs display
// names, not account IDs. Names must come from a separate pre-match list.
export function checkRebornRound(b: Binding, raw: string, names: unknown) {
  const roster=seats(b);
  const key=z.string().min(1).max(160);
  const links=z.array(z.object({
    id:key, account:key, team:key, name:z.string().min(1).max(64),
  }).strict()).max(64).parse(names);
  const byName=new Map<string,string>();
  const normalized=new Set<string>();
  for (const {id,account,team,name} of links) {
    const canonical=name.normalize("NFKC").toLowerCase();
    const seat=roster.get(id);
    if (!seat || seat.account!==account || seat.team!==team || normalized.has(canonical) ||
        name!==name.trim() || /[\r\n]/.test(name))
      throw Error("Ambiguous Reborn name or seat");
    normalized.add(canonical);
    byName.set(name,seat.team);
    roster.delete(id);
  }
  if (roster.size) throw Error("Missing Reborn name mapping");
  const outcomes=new Map<string,string>();
  let closed=false;
  for (const line of lines(raw)) {
    if (closed) throw Error("Unexpected data after round boundary");
    // Only accept the selected native messages, optionally with log prefixes.
    if (/^(?:\[[^\]]+\]\s*)*BF rotation: the round is over; .+ in \d+ s$/.test(line)) {
      closed=true;
      continue;
    }
    const row=/^(?:\[[^\]]+\]\s*)*BF server stats: round over, (.{1,64}) (won|lost)$/.exec(line);
    if (!row) throw Error("Unrecognized Reborn result line");
    const [,name,outcome]=row;
    const team=byName.get(name);
    if (!team || (outcomes.has(team) && outcomes.get(team)!==outcome))
      throw Error("Unexpected, duplicate or contradictory Reborn result");
    byName.delete(name);
    outcomes.set(team,outcome);
  }
  const won=[...outcomes].filter(([,outcome])=>outcome==="won");
  if (!closed || byName.size || won.length!==1) throw Error("Incomplete or undecided Reborn round");
  return {reportedWinner:won[0][0], matchedNames:links.length, accountsVerified:false};
}

// Games::FEAR::Log 0.02, parse(): a team heading, then a Player line and
// six per-player fields ending in Objective. Never reuse the previous row's
// values. Objective totals need not correspond to the match winner.
export function checkFearScoreboard(b: Binding, raw: string) {
  seats(b);
  const pending=new Map(b.roster.map(p=>[p.account,p]));
  const sides=new Map<string,string>();
  const teams=new Map<string,{players:number;score:number;objective:number}>();
  const fields=["score","kills","deaths","suicides","team kills","objective"];
  let stamp="",side="",index=0,score=0;
  let current: Binding["roster"][number] | undefined;
  for (const line of lines(raw)) {
    const row=/^\[([^\]]{1,64})\] (.+)$/.exec(line);
    if (!row) throw Error("Invalid Combat log line");
    const [,time,body]=row;
    if (!stamp) {
      if (!/^\*+ Results for Map\b/i.test(body)) throw Error("Missing Combat results heading");
      stamp=time;
      continue;
    }
    if (time!==stamp) throw Error("Mixed Combat scoreboard timestamps");
    const heading=/^Team: Team (\d)$/i.exec(body);
    if (heading && !current && (!side || sides.has(side)) && !sides.has(heading[1])) {
      side=heading[1];
      continue;
    }
    const player=/^Player: .+ \(uid: ([^()]+)\)$/i.exec(body);
    if (player && side && !current) {
      current=pending.get(player[1]);
      if (!current || current.side!==side || (sides.has(side) && sides.get(side)!==current.team))
        throw Error("Unexpected Combat UID or team");
      pending.delete(player[1]);
      sides.set(side,current.team);
      index=0;
      continue;
    }
    const stat=/^([a-z ]+): (\d{1,9})$/i.exec(body);
    if (!stat || !current || stat[1].toLowerCase()!==fields[index])
      throw Error("Missing, duplicate or out-of-order Combat field");
    if (index===0) score=Number(stat[2]);
    if (++index===fields.length) {
      const total=teams.get(current.team) ?? {players:0,score:0,objective:0};
      total.players++;
      total.score+=score;
      total.objective+=Number(stat[2]);
      teams.set(current.team,total);
      current=undefined;
    }
  }
  if (pending.size || current || teams.size!==2 || sides.size!==2 || !sides.has(side))
    throw Error("Incomplete Combat scoreboard");
  return {matchedUids:b.roster.length, totals:Object.fromEntries(teams), winnerVerified:false};
}
