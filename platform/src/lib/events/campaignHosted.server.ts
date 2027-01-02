import { z } from "zod";
import { sourceFinal } from "./campaignLogs";
import { eclipseHistory, type Binding, type Recording } from "./campaignReaders";

type Reservation = Binding & { game:string; edition:string };
const key = z.string().min(1).max(160);
const room = z.object({id:key, instance:key}).strict();
export type HostRoom = z.infer<typeof room>;
export type HostReader = (room:HostRoom, attempt:string)=>Promise<unknown>;

export function sourceMapAllowed(b:Reservation) {
  const tf=b.game==="team-fortress-2";
  const maps=tf?["koth_viaduct","koth_sawmill","koth_king"]:["de_dust2","de_inferno","de_nuke"];
  return (tf || b.game==="counter-strike-source") && b.edition==="official" && maps.includes(b.map);
}

export function checkSourceReservation(b:Reservation) {
  const sides = b.game === "team-fortress-2" ? ["Red","Blue"] : ["CT","TERRORIST"];
  if (!sourceMapAllowed(b) || ![4,6,8].includes(b.roster.length) ||
      !sides.every(side => b.roster.filter(p => p.side === side).length === b.roster.length / 2) ||
      new Set(b.roster.map(p => p.account)).size !== b.roster.length ||
      b.roster.some(p => p.bot || !/^7656\d{13}$/.test(p.account)))
    throw Error("Reserve equal Steam teams on a supported Source map");
}

// A room witness is independent of the score file. Closing a Source log
// alone does not mean a match ended or identify the players on each side.
export function sourceRecording(b:Reservation,body:string,observed:unknown):Recording {
  if(!sourceMapAllowed(b) || body.length>2048)
    throw Error("Provide a final score segment and a room witness for a campaign map");
  const witness=z.object({
    game:z.literal(b.game),map:z.literal(b.map),build:z.literal(b.build),attempt:z.literal(b.attempt),match:z.literal(b.match),
    started:z.number().int().positive(),ended:z.number().int().positive(),completed:z.literal(true),
    slots:z.array(z.object({slot:z.number().int().min(1).max(128),account:z.string().regex(/^7656\d{13}$/),
      side:z.string(),bot:z.literal(false)})).min(4).max(8)
  }).parse(observed);
  const {started,ended}=witness;
  if(started<b.startedAfter || ended>b.endedBy || started>=ended) throw Error("Outside the reservation window");
  const meta={attempt:b.attempt,match:b.match,map:b.map,build:b.build,started,ended};
  const slots=witness.slots;
  const connections=new Map(slots.map(p=>[String(p.slot),p.account]));
  if(slots.length!==b.roster.length || connections.size!==slots.length ||
    new Set(connections.values()).size!==slots.length ||
    slots.filter(p=>p.side===slots[0].side).length!==slots.length/2 ||
    slots.some(p=>!b.roster.some(seat=>!seat.bot && seat.account===p.account && seat.side===p.side)))
    throw Error("Expected two equal teams with the reserved Steam accounts");
  const [x,y]=sourceFinal(b.game,b,body).values();
  if(b.game==="team-fortress-2" ? Math.max(x,y)!==2 || x===y : x+y!==15)
    throw Error("Expected the final round limit for the campaign map");
  return {kind:"log",...meta,body,connections};
}

// Only the authenticated host transport can supply the observation. Keep the
// reservation separate from the evidence, including across a restart on a reused port.
export function checkHostReservation(b:Reservation, host:HostRoom) {
  room.parse(host);
  if(b.edition!=="official" || !["team-fortress-2","counter-strike-source","red-eclipse"].includes(b.game) ||
    b.roster.some(p=>p.bot) || b.match!==b.attempt) throw Error("Invalid host reservation");
  if(b.game==="red-eclipse" && (b.roster.length!==2 ||
      !["alpha","omega"].every(side=>b.roster.some(p=>p.side===side)))) throw Error("Reserve one player on each side");
  if(b.game!=="red-eclipse") checkSourceReservation(b);
}

export function readHostFinal(b:Reservation, host:HostRoom, data:unknown):{match:string; record:Recording} {
  checkHostReservation(b,host);
  const final=z.object({
    id:z.literal(host.id),instance:z.literal(host.instance),attempt:z.literal(b.attempt),
    game:z.literal(b.game),edition:z.literal(b.edition),build:z.literal(b.build),map:z.literal(b.map),
    completed:z.literal(true), uninterrupted:z.literal(true), started:z.number().int().positive(), ended:z.number().int().positive(),
    scores:z.string().max(2048).optional(), slots:z.array(z.unknown()).max(8).optional(),
    history:z.array(z.unknown()).max(1000).optional(),
  }).strict().parse(data);
  if(final.started<b.startedAfter || final.ended>b.endedBy || final.ended<=final.started) throw Error("Outside the reservation window");
  if(b.game==="team-fortress-2" || b.game==="counter-strike-source") {
    if(!final.scores || final.history) throw Error("Expected one closed Source log");
    return {match:b.match,record:sourceRecording(b,final.scores,{...final,match:b.match})};
  }
  if(!final.history || final.scores!==undefined || final.slots) throw Error("Expected native Red Eclipse history");
  // The native ID is only known at the end. The room observer records its
  // window independently, before fetching the server's rolling history.
  const match=b.map+"-"+final.ended/1000;
  const body=eclipseHistory({...b,match},final.history);
  if((body.ended-body.duration)*1000!==final.started) throw Error("Unrelated duel start");
  return {match,record:{kind:"provider",body}};
}
