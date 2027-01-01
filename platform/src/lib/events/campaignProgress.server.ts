import { z } from "zod";
import type { Round } from "./campaignFormats";
import type { Binding } from "./campaignReaders";

const id = z.string().trim().min(1).max(160);
const time = z.number().int().positive().safe();
const count = z.number().int().min(0).max(1_000_000);
const envelope = z.object({ attempt:id, match:id, map:id, build:id, started:time, ended:time });

// Date format in Java Edition's per-player advancement files. A second
// containing the start of the reservation is ambiguous, so fail closed.
function criterionTime(value:string) {
  const parts = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)$/.exec(value);
  if (!parts) throw Error("Unknown advancement timestamp");
  const local = parts[1]+"T"+parts[2];
  const t = Date.parse(local+parts[3]+":"+parts[4]);
  if (!Number.isFinite(t) || new Date(local+"Z").toISOString().slice(0,19)!==local)
    throw Error("Invalid advancement timestamp");
  return t;
}

const achievement = z.object({done:z.boolean(), criteria:z.record(id,z.string().max(35))});
const java = envelope.extend({
  source:z.literal("java-advancements"), world:id, objective:z.string().regex(/^minecraft:[a-z0-9_/-]+$/),
  // Collect only the requested key, never unrelated player history.
  snapshots:z.array(z.object({
    uuid:z.string().uuid(), before:achievement.nullable(), after:achievement.nullable(),
  }).strict()).min(2).max(128),
}).strict();

export function javaProgress(b:Binding,body:unknown):Round {
  const {snapshots,world,objective,...meta}=java.parse(body);
  const users=new Map(snapshots.map(s=>[s.uuid,s]));
  if (new Set(b.roster.map(p=>p.side)).size!==1 ||
      world!==b.goal?.world || objective!==b.goal.objective || b.goal.target===undefined ||
      b.goal.target!==users.size || users.size!==snapshots.length || users.size!==b.roster.length)
    throw Error("Unbound advancement snapshots");
  let before=0, after=0;
  const players=b.roster.map(({account,side,bot})=>{
    const pair=users.get(account);
    if(!pair || bot)throw Error("Missing Java player");
    const old=pair.before, next=pair.after;
    if(old?.done)before++;
    if(next?.done)after++;
    const prior=old?.criteria??{};
    const current=next?.criteria??{};
    if((old?.done && !next?.done) || Object.entries(prior).some(([k,v])=>
      current[k]!==v || criterionTime(v)>=meta.started))throw Error("Advancement rollback or changed baseline");
    let gained=false;
    for(const [key,value] of Object.entries(current)){
      if(Object.hasOwn(prior,key))continue;
      const t=criterionTime(value);
      if(t<=meta.started || t>meta.ended)throw Error("Advancement outside the round");
      gained=true;
    }
    if((old?.done && !Object.keys(prior).length) || (next?.done && !old?.done && !gained))
      throw Error("Missing advancement criteria");
    return {account,side,bot,score:next?.done && !old?.done ? 1 : 0};
  });
  return {...meta,players,result:{kind:"world",world,objective,before,after}};
}

// Open Annihilation v0.9.13 docs/replays.md. The host supplies the original
// meta.json and its own replay index together. Ignore names and chat.
const seat=z.number().int().positive().max(255);
// Dune reports identify the accounts, while Open Annihilation recordings
// identify numbered seats. In both cases check the pre-game assignments.
export const duelObservation=z.object({
  attempt:id, map:id, build:id,
  players:z.array(z.object({side:id,account:id})).length(2),
});

export function checkDuelSeats(b:Binding,observation:z.infer<typeof duelObservation>) {
  const observed=new Map(observation.players.map(p=>[p.side,p.account]));
  if (observation.attempt!==b.attempt || observation.map!==b.map || observation.build!==b.build ||
      observed.size!==2 || new Set(observed.values()).size!==2 || b.roster.length!==2 ||
      b.roster.some(p=>p.bot || observed.get(p.side)!==p.account))
    throw Error("Commander accounts did not match the observed duel");
}

const duel=envelope.extend({
  source:z.literal("oa-replay"),
  observation:duelObservation,
  meta:z.object({
    oademo:z.literal(1),
    recording:z.object({sha256:z.string().regex(/^[0-9a-f]{64}$/)}),
    recorded:z.object({by:id,how:z.literal("multiplayer"),after_crash:z.literal(false)}),
    game:z.object({kind:z.literal("multiplayer"),ended:z.literal("finished"),length_ticks:time}),
    map:z.object({name:id}),
    players:z.array(z.object({number:seat,kind:z.literal("human")})).length(2),
  }),
  index:z.object({
    oademo_timeline:z.literal(1),
    length:z.object({ticks:time}),
    ended:z.object({how:z.literal("finished"),tick:time}),
    verdict:z.object({finished:z.literal(true),clean:z.literal(true),paced:z.literal(true),
      content_differs:z.literal(false),errors:z.literal(0)}),
    result:z.object({by:z.literal("commanders"),winners:z.array(seat).length(1)}),
    players:z.array(z.object({number:seat,watcher:z.literal(false),
      final:z.object({kills:count,losses:count,commanders_lost:count})})).length(2),
  }),
}).strict();

export function commanderDuel(b:Binding,body:unknown):Round {
  const {meta,index,observation,...round}=duel.parse(body);
  checkDuelSeats(b,observation);
  const seats=new Set(meta.players.map(p=>p.number));
  const winner=index.result.winners[0];
  if(round.match!==meta.recording.sha256 || meta.map.name!==round.map ||
    meta.recorded.by!=="open-annihilation "+round.build.replace(/^v/,"") ||
    meta.game.length_ticks!==index.length.ticks || index.ended.tick!==index.length.ticks ||
    seats.size!==2 || b.roster.length!==2 || new Set(b.roster.map(p=>p.side)).size!==2 ||
    !seats.has(winner) || new Set(index.players.map(p=>p.number)).size!==2)
    throw Error("Unrelated commander duel");
  const players=index.players.map(({number,final})=>{
    const person=b.roster.find(p=>p.side===String(number));
    if(!person || person.bot || !seats.has(number) || final.commanders_lost!==(winner===number?0:1))
      throw Error("Unconfirmed commander result");
    return {account:person.account,side:person.side,bot:false,kills:final.kills,deaths:final.losses};
  });
  return {...round,players,result:{kind:"strategy",winner:String(winner)}};
}
