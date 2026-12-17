import { NextResponse } from "next/server";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { hostNetwork } from "@/lib/gameHost/client";

async function report(action: "status"|"sync"|"block"|"release", key?:string){
  try {
    return NextResponse.json(await hostNetwork(action,key),{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return NextResponse.json({error:"Network supervisor unavailable. No change confirmed."},{status:503});
  }
}
export async function GET(){
  const {error}=await requireAdminViewSession();
  return error || report("status");
}
export async function POST(req:Request){
  const {error}=await requireAdminSession();
  if(error)return error;
  if(!req.headers.get("content-type")?.startsWith("application/json") ||
     req.headers.get("sec-fetch-site")==="cross-site")return new Response(null,{status:403});
  const input=await req.json().catch(()=>null);
  if(input?.action==="sync")return report("sync");
  if((input?.action==="block"||input?.action==="release") && typeof input.key==="string" && /^[A-Za-z0-9_-]{1,96}$/.test(input.key))
    return report(input.action,input.key);
  return NextResponse.json({error:"Choose a room and a valid action."},{status:400});
}
