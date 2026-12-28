import type { Round } from "./campaignFormats";
import type { Binding } from "./campaignReaders";
import type { LogSegment } from "./campaignLogs";

export const kartSlug = "sonic-robo-blast-2-kart";
export const kartTrack = /^MAP(?:0[1-9]|[1-9]\d|[A-Z][0-9A-Z])$/;

export function kartOrder(b:Pick<Binding,"attempt"|"map"|"build"|"match"|"roster">) {
  const n=b.roster.length;
  if (b.build!=="1.6" || !kartTrack.test(b.map) || !/^[a-f0-9]{32}$/.test(b.attempt) ||
      b.match!==b.attempt || n<2 || n>16 || b.roster.some(p=>p.bot || !p.account || !p.side || !p.team || !p.id) ||
      (["account","side","id","team"] as const).some(key=>new Set(b.roster.map(p=>p[key])).size!==n))
    throw Error("Reserve one fresh SRB2Kart race with 2–16 distinct human drivers");
  return [b.attempt,b.map,n].join("\n")+"\n";
}

// Stock v1.6 Y_CompareRace uses elapsed tics. Ignore names and points from
// earlier races. When there is a tie the current series needs a fresh race.
export function kartRound(b:Binding,s:LogSegment):Round {
  kartOrder(b);
  const n=b.roster.length;
  if (s.body.length>2048 || s.connections.size!==n || s.match!==b.match || s.map!==b.map ||
      s.attempt!==b.attempt || s.build!==b.build || s.started<b.startedAfter || s.ended>b.endedBy ||
      !Number.isSafeInteger(s.ended-s.started) || s.ended<=s.started)
    throw Error("Unrelated SRB2Kart recording");
  const rows=s.body.replace(/\r?\n$/,"").split(/\r?\n/);
  if (rows.shift()!==["KART","1.6",b.attempt,b.map,n].join(" ") || rows.pop()!=="END" || rows.length!==2*n)
    throw Error("Expected one complete SRB2Kart race");
  const grid=new Map<string,Binding["roster"][number]>();
  const linked=new Set<string>();
  for (const row of rows.slice(0,n)) {
    const slot=/^GRID ([0-9]|1[0-5])$/.exec(row)?.[1];
    const person=slot!==undefined && b.roster.find(p=>p.account===s.connections.get(slot));
    if (!slot || !person || grid.has(slot) || linked.has(person.account)) throw Error("Unlinked SRB2Kart slot");
    grid.set(slot,person);
    linked.add(person.account);
  }
  const times=new Set<number>();
  const results=rows.slice(n).map(row=>{
    const entry=/^TIME ([0-9]|1[0-5]) ([1-9]\d{0,7})$/.exec(row);
    const person=entry && grid.get(entry[1]);
    if (!entry || !person) throw Error("Unknown or repeated SRB2Kart finisher");
    grid.delete(entry[1]);
    const tics=Number(entry[2]);
    if (tics>Math.ceil((s.ended-s.started)*35/1000) || times.has(tics)) throw Error("Impossible or tied SRB2Kart time");
    times.add(tics);
    return {account:person.account,tics};
  });
  const finish=results.sort((a,b)=>a.tics-b.tics).map(({account},i)=>({account,position:i+1}));
  const players=b.roster.map(({account,side})=>({account,side,bot:false}));
  const {match,attempt,build,map,started,ended}=s;
  return {match,attempt,build,map,started,ended,players,result:{kind:"racing",finish}};
}
