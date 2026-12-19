import dbConnect from "@/lib/db";
import {NetworkIncident} from "@/lib/models/NetworkIncident";
import { NextResponse } from "next/server";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { hostNetwork,type NetworkAction } from "@/lib/gameHost/client";

async function report(action:NetworkAction,key?:string,actor?:string,period?:number){
  try {
    return NextResponse.json(await hostNetwork(action,key,actor,period),{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return NextResponse.json({error:"Network supervisor unavailable. No change confirmed."},{status:503});
  }
}
export async function GET(req:Request){
  const {error}=await requireAdminViewSession();
  if(error)return error;
  const q=new URL(req.url).searchParams;
  if(q.get("view")==="trends"){
    await dbConnect();
    const trends=await NetworkIncident.aggregate([
      {$match:{at:{$gte:new Date(Date.now()-7*86400000)},level:{$in:["defensive","emergency"]}}},
      {$group:{_id:{game:"$game",version:"$version"},transitions:{$sum:1},nodes:{$addToSet:"$node"},last:{$max:"$at"}}},
      {$project:{_id:0,game:"$_id.game",version:"$_id.version",transitions:1,nodes:{$size:"$nodes"},last:1}},
      {$sort:{last:-1}},{$limit:100},
    ]).option({maxTimeMS:2000});
    return NextResponse.json(trends,{headers:{"Cache-Control":"private, no-store"}});
  }
  const key=q.get("key");
  if(!key)return report("status");
  const period=Number(q.get("period")||60);
  if(!/^[A-Za-z0-9_-]{1,96}$/.test(key)||![5,60,300,3600].includes(period))return new Response(null,{status:400});
  return report("detail",key,undefined,period);
}
export async function POST(req:Request){
  const {error,session}=await requireAdminSession();
  if(error)return error;
  if(!req.headers.get("content-type")?.startsWith("application/json") ||
     req.headers.get("sec-fetch-site")==="cross-site")return new Response(null,{status:403});
  const input=await req.json().catch(()=>null);
  if(input?.action==="sync")return report("sync");
  if(["block","release","observe","auto","elevate","baseline"].includes(input?.action) && typeof input.key==="string" && /^[A-Za-z0-9_-]{1,96}$/.test(input.key))
    return report(input.action,input.key,session?.user?.id);
  return NextResponse.json({error:"Choose a room and a valid action."},{status:400});
}
