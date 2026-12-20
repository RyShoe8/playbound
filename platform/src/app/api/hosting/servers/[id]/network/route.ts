import {getFriendsUserId} from "@/lib/friendsAuth";
import {authorizeServer} from "@/lib/dedicatedHosting/access";
import {hostNetwork} from "@/lib/gameHost/client";
import {customerTraffic} from "@/lib/gameHost/traffic";
import {NetworkPreference} from "@/lib/models/NetworkIncident";
import {saveEvent} from "@/lib/telemetry/server/saveEvent";

type Context={params:Promise<{id:string}>};
// Collapse concurrent authenticated customer reads to one host snapshot.
// Only the per-server projection below is allowed to leave this process.
let pending:ReturnType<typeof hostNetwork>|undefined;
let until=0;
function snapshot(){
  if(!pending||Date.now()>until){
    until=Date.now()+10000;
    pending=hostNetwork();
  }
  return pending;
}
async function handle(req:Request,ctx:Context){
  const userId=await getFriendsUserId(req);
  if(!userId)return new Response(null,{status:401});
  const id=(await ctx.params).id.toLowerCase();
  const auth=await authorizeServer(userId,id,"server:view");
  if("error" in auth)return Response.json({error:auth.error},{status:auth.status});
  const _id=userId+"/"+id;
  if(req.method==="POST"){
    if(!req.headers.get("content-type")?.startsWith("application/json")||req.headers.get("sec-fetch-site")==="cross-site")
      return new Response(null,{status:403});
    const input=await req.json().catch(()=>null);
    if(input?.report===true){
      const bucket=Math.floor(Date.now()/900000);
      const result=await NetworkPreference.updateOne({_id,lastReport:{$ne:bucket}},
        {$set:{userId,serverId:id,lastReport:bucket}},{upsert:true})
        .catch(e=>{if(e.code!==11000)throw e;return null;});
      if(result)try{
        const report=await snapshot().catch(()=>null);
        const traffic=report?customerTraffic(report,id,Date.now()/1000):null;
        await saveEvent({event:"community_server_reconcile_failed",properties:{
        source:"website",phase:"network_firewall",code:"PLAYER_CONNECTIVITY_REPORT",area:"hosting",
        gameSlug:auth.server.gameSlug,serverId:id,severity:"high",
        message:"A member reported connection issues on room "+id+". Traffic "+(traffic?.level??"unavailable")+
          (traffic?.active?" with temporary limits active.":".") }});
      }catch{
        await NetworkPreference.updateOne({_id,lastReport:bucket},{$unset:{lastReport:1}});
        return Response.json({error:"Report unavailable"},{status:503});
      }
    }else if(typeof input?.notify==="boolean"&&auth.role==="owner"){
      await NetworkPreference.updateOne({_id},{$set:{userId,serverId:id,notify:input.notify}},{upsert:true});
    }else return new Response(null,{status:400});
    return Response.json({ok:true});
  }
  const report=await snapshot().catch(()=>null);
  if(!report)return Response.json({error:"Traffic status unavailable."},{status:503});
  const pref=auth.role==="owner"?await NetworkPreference.findById(_id):null;
  return Response.json({...customerTraffic(report,id,Date.now()/1000),notify:!!pref?.notify},
    {headers:{"Cache-Control":"private, no-store"}});
}
export {handle as GET,handle as POST};
