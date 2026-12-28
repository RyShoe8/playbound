import { z } from "zod";
import type { Binding } from "./campaignReaders";
import type { Round } from "./campaignFormats";

export const gesSlug="goldeneye-source";
export const gesMap=/^ge_[a-z0-9_]{1,60}$/;
const steam=/^7656\d{13}$/;
const team=z.enum(["2","3"]);
const report=z.object({
  source:z.literal("ges-team"), build:z.literal("5.0.6"), map:z.string().regex(gesMap),
  attempt:z.string().regex(/^[a-f0-9]{32}$/),
  started:z.number().int().positive(), ended:z.number().int().positive(),
  seats:z.array(z.object({account:z.string().regex(steam),side:team}).strict()).min(2).max(32),
  rounds:z.array(z.object({
    number:z.number().int().positive(), team, score:z.number().int().min(-32768).max(32767),
    seconds:z.number().int().min(1).max(32767), final:z.boolean(),
  }).strict()).min(1).max(64),
}).strict();

export function gesOrder(b:Pick<Binding,"build"|"match"|"attempt"|"map"|"roster">) {
  const n=b.roster.length;
  const teams=new Map(b.roster.map(p=>[p.side,p.team]));
  if (b.build!=="5.0.6" || !gesMap.test(b.map) || !/^[0-9a-f]{32}$/.test(b.attempt) || b.attempt!==b.match ||
      n<2 || n>32 || new Set(b.roster.map(p=>p.account)).size!==n || new Set(b.roster.map(p=>p.id)).size!==n ||
      teams.size!==2 || !teams.has("2") || !teams.has("3") || teams.get("2")===teams.get("3") ||
      b.roster.some(p=>p.bot || !steam.test(p.account) || !p.team || !p.id || teams.get(p.side)!==p.team) ||
      b.roster.filter(p=>p.side==="2").length!==n/2)
    throw Error("Reserve a private GoldenEye 5.0.6 map with two balanced Steam teams");
  return [b.attempt,b.map,n,...b.roster.flatMap(p=>[p.account,p.side])].join("\n")+"\n";
}

export function goldenEyeRound(b:Binding,body:unknown):Round {
  gesOrder(b);
  const {seats,rounds,started,ended,attempt,build,map}=report.parse(body);
  if (attempt!==b.attempt || map!==b.map || started<b.startedAfter || ended>b.endedBy || ended<=started ||
      seats.length!==b.roster.length || new Set(seats.map(p=>p.account)).size!==seats.length ||
      seats.some(p=>!b.roster.some(s=>p.account===s.account && p.side===s.side)))
    throw Error("Unrelated GoldenEye recording");
  // The stock event carries the winning score only. Count round wins, never
  // infer the losing score, add individual frags or invent a match total.
  let seconds=0, margin=0;
  for (const [i,r] of rounds.entries()) {
    if (r.number!==i+1 || r.final!==(i===rounds.length-1)) throw Error("Incomplete GoldenEye map");
    seconds+=r.seconds;
    margin+=r.team==="2"?1:-1;
  }
  if (seconds>Math.ceil((ended-started)/1000)+1) throw Error("Impossible GoldenEye duration");
  const players=seats.map(p=>({...p,bot:false}));
  return {started,ended,attempt,match:attempt,build,map,players,
    result:{kind:"teams",winner:margin===0?null:margin>0?"2":"3"}};
}
