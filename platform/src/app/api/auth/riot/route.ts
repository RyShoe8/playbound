import {randomBytes} from "node:crypto";
import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {z} from "zod";
import {getFriendsUserId} from "@/lib/friendsAuth";
import {riotConfigured,riotLinks} from "@/lib/events/valorant.server";
import {inPreview} from "@/lib/preview";

const stateName="__Host-pb-riot";
const enabled=()=>inPreview("party")&&riotConfigured()&&process.env.PLAYBOUND_CAMPAIGN_ROOMS==="1";
function back(status:string){
  return NextResponse.redirect(new URL("/events/riot?status="+status,process.env.RIOT_REDIRECT_URI!),303);
}
export async function POST(req:Request){
  const id=await getFriendsUserId();
  const origin=new URL(req.url).origin;
  if(!id||req.headers.get("origin")!==origin)return new Response(null,{status:403});
  const form=await req.formData();
  const jar=await cookies();
  if(form.get("action")==="unlink"){
    jar.delete(stateName);
    await (await riotLinks()).deleteOne({_id:id});
    // Players can still withdraw consent during a provider outage or key rotation.
    return NextResponse.redirect(new URL("/events/riot?status=unlinked",origin),303);
  }
  if(!enabled()||origin!==new URL(process.env.RIOT_REDIRECT_URI!).origin||form.get("consent")!=="yes")return new Response(null,{status:403});
  const state=randomBytes(24).toString("hex");
  jar.set(stateName,state+"."+id,{httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:600});
  const url=new URL("https://auth.riotgames.com/authorize");
  url.search=new URLSearchParams({state,client_id:process.env.RIOT_CLIENT_ID!,redirect_uri:process.env.RIOT_REDIRECT_URI!,
    response_type:"code",scope:"openid"}).toString();
  return NextResponse.redirect(url,303);
}
export async function GET(req:Request){
  if(!enabled())return new Response(null,{status:404});
  const id=await getFriendsUserId();
  const jar=await cookies(),expected=jar.get(stateName)?.value;
  const params=new URL(req.url).searchParams,state=params.get("state"),code=params.get("code");
  if(!id||!state||expected!==state+"."+id)return back("retry");
  jar.delete(stateName);
  if(params.get("error")==="access_denied")return back("cancelled");
  if(!code||params.has("error"))return back("retry");
  try{
    const auth=Buffer.from(process.env.RIOT_CLIENT_ID+":"+process.env.RIOT_CLIENT_SECRET).toString("base64");
    const token=await fetch("https://auth.riotgames.com/token",{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(7000),
      headers:{Authorization:"Basic "+auth},body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:process.env.RIOT_REDIRECT_URI!})});
    if(!token.ok)return back("retry");
    const {access_token}=z.object({access_token:z.string().min(1)}).parse(await token.json());
    const account=await fetch("https://americas.api.riotgames.com/riot/account/v1/accounts/me",{redirect:"error",cache:"no-store",
      headers:{Authorization:"Bearer "+access_token},signal:AbortSignal.timeout(7000)});
    if(!account.ok)return back("retry");
    const {puuid}=z.object({puuid:z.string().regex(/^[\w-]{12,150}$/)}).parse(await account.json());
    const links=await riotLinks();
    await links.createIndex({puuid:1},{unique:true});
    await links.updateOne({_id:id},{$set:{puuid,linkedAt:new Date()}},{upsert:true});
    return back("linked");
  }catch{return back("retry");}
}
