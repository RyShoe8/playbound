import {timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {reportFaults} from "@/lib/gameHost/networkIncidents";
import {deliverTransitions} from "@/lib/gameHost/trafficAlerts";

const at=z.number().int().nonnegative();
const id=z.string().regex(/^[a-zA-Z0-9_-]{1,96}$/);
const batch=z.array(z.union([
  z.object({at,code:z.string().regex(/^[A-Z_]{3,40}$/)}).strict(),
  z.object({
    at,key:id.or(z.literal("")),game:id.or(z.literal("")),kind:z.enum(["node","party","community","customer"]),
    level:z.enum(["elevated","defensive","emergency","recovery","normal"]),
    version:z.number().int().positive(),active:z.boolean(),
    reasons:z.array(z.enum(["Packet surge","Connection or query surge","High rejection rate","Invalid traffic","Node pressure"])).max(5),
    pps:z.number().finite().nonnegative().optional(),filtered:z.number().finite().nonnegative().optional(),
  }).strict().refine(e=>e.kind==="node"?e.key===""&&e.game==="":!!e.key&&!!e.game),
])).min(1).max(32);

export function HEAD(){
  return new Response(null,{status:204,headers:{"Cache-Control":"no-store","X-PlayBound-Receiver":"network-v1"}});
}

export async function POST(req:Request){
  const secret=process.env.GAME_HOST_SECRET;
  const actual=Buffer.from(req.headers.get("authorization")||"");
  const expected=Buffer.from("Bearer "+secret);
  if(!secret||actual.length!==expected.length||!timingSafeEqual(actual,expected))
    return new Response(null,{status:401});
  const length=Number(req.headers.get("content-length"));
  if(!length||length>32768)return new Response(null,{status:413});
  const parsed=batch.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  const now=Math.floor(Date.now()/1000);
  const rows=parsed.data.filter(e=>e.at>=now-86400&&e.at<=now+10);
  try{
    await reportFaults(rows.filter(e=>"code" in e));
    await deliverTransitions(rows.filter(e=>"level" in e),now);
    return Response.json({received:parsed.data.length});
  }catch{
    return new Response(null,{status:503});
  }
}
