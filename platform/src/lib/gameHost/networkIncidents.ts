import {NetworkIncident} from "@/lib/models/NetworkIncident";
import {deliverTransitions,openIncidentStore} from "./trafficAlerts";
import { hostNetwork, isGameHostConfigured } from "./client";
import { saveEvent } from "@/lib/telemetry/server/saveEvent";

const messages: Record<string,string> = {
  MONITOR_FAILED:"Room traffic measurements are unavailable. Check the observer service.",
  NODE_PRESSURE:"Connection tracking or interface capacity is under pressure. Check upstream mitigation.",
  PROFILE_DENIED:"Rejected a game outside the approved network profiles.",
  PORT_DENIED:"Rejected a port outside its game allocation.",
  ORPHANED_ACCESS:"A public port no longer belongs to a running game.",
  PORT_CONFLICT:"Two rooms requested the same public socket.",
  SOCKET_MISSING:"A room no longer owns its gameplay listener.",
  NETWORK_SYNC_FAILED:"The firewall supervisor could not reconcile game ports.",
  FIREWALL_DRIFT:"The active firewall differed from its expected rules.",
  LEASE_EXPIRED:"The agent did not renew game access before expiration.",
  NETWORK_OFFLINE:"The hosting agent could not confirm current firewall protection.",
};
export async function reportFaults(events:{code:string;at:number}[]){
  const node=process.env.GAME_HOST_NODE_ID||"primary";
  const unique=new Map<string,{code:string;at:number}>();
  for(const e of events){
    if(Object.hasOwn(messages,e.code))unique.set([node,"fault",e.code,Math.floor(e.at/1800)].join("/"),e);
  }
  if(!unique.size)return;
  await openIncidentStore();
  for(const [_id,{code,at}] of unique){
    const now=Date.now();
    const claim=await NetworkIncident.findOneAndUpdate({_id,delivered:{$ne:true},
      $or:[{claimedAt:{$exists:false}},{claimedAt:{$lt:new Date(now-180000)}}]},
      {$set:{claimedAt:new Date(now)},$setOnInsert:{at:new Date(at*1000),node,kind:"fault",level:code}},
      {upsert:true,returnDocument:"after"}).catch((err: {code?:number})=>{if(err.code!==11000)throw err;return null;});
    if(!claim){
      if(await NetworkIncident.exists({_id,delivered:true}))continue;
      throw Error("Incident delivery in progress");
    }
    await saveEvent({event:"community_server_reconcile_failed",properties:{
      source:"website",area:"hosting",phase:"network_firewall",code,message:messages[code],
      severity:["PROFILE_DENIED","PORT_DENIED","NODE_PRESSURE","ORPHANED_ACCESS","NETWORK_OFFLINE","FIREWALL_DRIFT"].includes(code)?"critical":"high",
    }});
    await NetworkIncident.updateOne({_id},{$set:{delivered:true}});
  }
}
export async function reportFirewallIncidents(){
  if(!isGameHostConfigured()) return;
  const now=Math.floor(Date.now()/1000);
  const report=await hostNetwork().catch(()=>null);
  const events=report?.history.filter(e=>e.at>now-1800)??[];
  if(!report || now-report.updated>125)events.push({at:now,key:"",code:"NETWORK_OFFLINE",detail:""});
  if(report && report.protection!==undefined){
    const p=report.protection;
    const bucket=now-now%1800;
    if(!p?.valid||now-p.at>25)events.push({at:bucket,key:"",code:"MONITOR_FAILED",detail:""});
    else if(p.node?.pressure)events.push({at:bucket,key:"",code:"NODE_PRESSURE",detail:""});
  }
  await reportFaults(events);
  await deliverTransitions(report?.protection?.events??[],now);
}
