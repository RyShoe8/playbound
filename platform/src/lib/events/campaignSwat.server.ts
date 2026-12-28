import type { Round } from "./campaignFormats";
import type { Binding } from "./campaignReaders";
import type { LogSegment } from "./campaignLogs";

// Julia compresses the names in stock reports and omits zero-valued defaults.
const maps = [
  "A-Bomb Nightclub","Brewer County Courthouse","Children of Taronne Tenement",
  "DuPlessis Diamond Center","Enverstar Power Plant","Fairfax Residence",
  "Food Wall Restaurant","Meat Barn Restaurant","Mt. Threshold Research Center",
  "Northside Vending","Old Granite Hotel","Qwik Fuel Convenience Store","Red Library Offices",
  "Riverside Training Facility","St. Michael's Medical Center","The Wolcott Projects","Victory Imports Auto Center",
];

// Original SWAT 4, Julia tracker v1/v2. See apps/tracker/schema.py in
// sergeii/swat4stats. Only extract fields used by the co-op mission. Server
// IDs belong to one round, so an independent slot map is always required.
export function swatRound(b:Binding, segment:LogSegment):Round {
  if (segment.body.length > 512 * 1024) throw Error("Oversized SWAT report");
  const fields = new Map<string,string>();
  const officers = new Set<string>(), objectives = new Set<string>();
  for (const [raw,value] of new URLSearchParams(segment.body.trim())) {
    if (!/^\d+(?:(?:\.\d+)+|(?:\[\d+\])+)?$/.test(raw)) throw Error("Invalid Julia field");
    const key = raw.replace(/\[(\d+)\]/g, ".$1");
    const [group,index] = key.split(".");
    if ((group==="27" || group==="25") && index) {
      if (!/^(0|[1-9]\d?)$/.test(index)) throw Error("Invalid Julia index");
      (group==="27" ? officers : objectives).add(index);
    }
    if (!/^(0|5|6|8|9|11|15|16|22|25\.\d+\.[01]|27\.\d+\.(0|2|6|7|38))$/.test(key)) continue;
    if (fields.has(key) || !value) throw Error("Ambiguous Julia report");
    fields.set(key,value);
  }
  const get=(name:string)=>fields.get(name)??"";
  function int(name:string) {
    if(!/^(?:0|[1-9]\d{0,6})$/.test(get(name)))throw Error("Missing SWAT value");
    return Number(get(name));
  }
  // SWAT4Stats uses the server timestamp for transmission, not the round
  // clock. Compare game duration to the observed window instead.
  const elapsed=int("16"), absolute=int("15"), outcome=int("22");
  function intOrDefault(name:string) { return fields.has(name) ? int(name) : 0; }
  const mapCode=get("9") || "0";
  const mapName=/^\d+$/.test(mapCode) ? maps[intOrDefault("9")] : mapCode;
  if (get("0")!==b.match || !["","0","SWAT 4"].includes(get("5")) || get("6")!=="1.1" || b.build!=="1.1" ||
      !["3","CO-OP"].includes(get("8")) || !mapName || b.map!==mapName || ![10,11].includes(outcome) ||
      !elapsed || elapsed>absolute || absolute>Math.ceil((segment.ended-segment.started)/1000) ||
      !officers.size || int("11")!==officers.size || segment.connections.size!==officers.size ||
      b.roster.length!==officers.size || new Set(b.roster.map(p=>p.side)).size!==1)
    throw Error("Unrelated SWAT co-op report");
  const objective=b.goal?.objective;
  if (objective!=="mission" && objective!=="rescue-civilians") throw Error("Unknown SWAT objective");
  const goals = new Map<number,number>();
  for(const index of objectives) {
    const id=int("25."+index+".0"), status=intOrDefault("25."+index+".1");
    if (goals.has(id) || status>2) throw Error("Ambiguous SWAT objective");
    goals.set(id,status);
  }
  if (objective==="rescue-civilians" && !goals.has(26)) throw Error("No civilian rescue objective");
  const users = new Set<string>();
  const players = [...officers].map(i=>{
    const prefix="27."+i+".";
    const account=segment.connections.get(String(int(prefix+"0")));
    const seat=b.roster.find(p=>p.account===account);
    const active=int(prefix+"7");
    if(!seat || seat.bot || users.has(seat.account) || !["","0","False"].includes(get(prefix+"2")) ||
        !["","0","2"].includes(get(prefix+"6")) || ![2,3,4].includes(int(prefix+"38")) ||
        !active || active<elapsed-2 || active>absolute+1)
      throw Error("Unconfirmed SWAT officer");
    users.add(seat.account);
    return {account:seat.account,side:seat.side,bot:false};
  });
  // Mission success can coexist with a failed optional objective. Individual
  // kills, procedure points and officer injuries do not settle a rescue.
  const cleared=outcome===10 && (objective==="mission" || goals.get(26)===1);
  const {attempt,match,map,build,started,ended}=segment;
  return {attempt,match,map,build,started,ended,players,result:{kind:"cooperative",objective,cleared}};
}
