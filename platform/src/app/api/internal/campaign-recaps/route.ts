import {timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {runWorker} from "@/lib/events/recapJobs.server";

export const maxDuration=60;
const sha=z.string().regex(/^[a-f0-9]{64}$/);
const digest=z.object({sha,bytes:z.number().int().positive().max(64*1024*1024)}).strict();
const id=z.string().regex(/^[a-f0-9]{24}-[0-4]-[a-f0-9]{32}-[a-f0-9]{64}-1$/);
const run={id,lease:z.string().uuid()};
const transfer={...run,video:digest,poster:digest.extend({bytes:z.number().int().positive().max(1024*1024)})};
const schema=z.discriminatedUnion("action",[
  z.object({action:z.literal("offer"),event:z.string().regex(/^[a-f0-9]{24}$/),attempt:z.string().regex(/^[a-f0-9]{32}$/),match:sha,source:digest}).strict(),
  z.object({action:z.literal("stored"),id}).strict(),
  z.object({action:z.literal("claim")}).strict(),
  z.object({action:z.literal("fail"),...run}).strict(),
  z.object({action:z.literal("export"),...transfer}).strict(),
  z.object({action:z.literal("finish"),...transfer,seconds:z.number().positive().max(61),
    metrics:z.record(z.string().regex(/^[a-zA-Z]{1,24}$/),z.number().finite().nonnegative())}).strict()
]);
export async function POST(req:Request){
  const auth=Buffer.from(req.headers.get("authorization")??"");
  const allows=(key?:string)=>{
    const target=Buffer.from("Bearer "+key);
    return !!key&&key.length>=32&&target.length===auth.length&&timingSafeEqual(auth,target);
  };
  const source=allows(process.env.RECAP_INGEST_TOKEN),worker=allows(process.env.RECAP_RENDER_TOKEN);
  if(source===worker)return new Response(null,{status:403});
  if(Number(req.headers.get("content-length")??0)>4096)return new Response(null,{status:413});
  const input=schema.safeParse(await req.json().catch(()=>null));
  if(!input.success||source!==["offer","stored"].includes(input.data.action))return new Response(null,{status:400});
  try{return Response.json(await runWorker(input.data),{headers:{"Cache-Control":"no-store"}});}
  catch{return new Response(null,{status:409});}
}
