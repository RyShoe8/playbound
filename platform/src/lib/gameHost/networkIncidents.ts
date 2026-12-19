import {deliverTransitions} from "./trafficAlerts";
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
const sent=new Map<string,number>();
export async function reportFirewallIncidents(){
  if(!isGameHostConfigured()) return;
  const now=Math.floor(Date.now()/1000);
  const report=await hostNetwork().catch(()=>null);
  const events=report?.history.filter(e=>e.at>now-600)??[];
  if(!report || now-report.updated>125)events.push({at:now,key:"",code:"NETWORK_OFFLINE",detail:""});
  if(report && report.protection!==undefined){
    const p=report.protection;
    const bucket=now-now%1800;
    if(!p?.valid||now-p.at>25)events.push({at:bucket,key:"",code:"MONITOR_FAILED",detail:""});
    else if(p.node?.pressure)events.push({at:bucket,key:"",code:"NODE_PRESSURE",detail:""});
  }
  for(const code of new Set(events.map(e=>e.code))){
    if(!Object.hasOwn(messages,code))continue;
    const latest=Math.max(...events.filter(e=>e.code===code).map(e=>e.at));
    if(latest<=(sent.get(code)??0))continue;
    await saveEvent({event:"community_server_reconcile_failed",properties:{
      source:"website",area:"hosting",phase:"network_firewall",code,message:messages[code],
      severity:["PROFILE_DENIED","PORT_DENIED","NODE_PRESSURE","ORPHANED_ACCESS","NETWORK_OFFLINE","FIREWALL_DRIFT"].includes(code)?"critical":"high",
    }});
    sent.set(code,latest);
  }
  await deliverTransitions(report?.protection?.events??[],now);
}
