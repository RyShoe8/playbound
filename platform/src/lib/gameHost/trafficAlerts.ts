import dbConnect from "@/lib/db";
import CommunityServer from "@/lib/models/CommunityServer";
import Notification from "@/lib/models/Notification";
import User from "@/lib/models/User";
import {NetworkIncident,NetworkPreference} from "@/lib/models/NetworkIncident";
import {eventKey} from "./traffic";
import type {TrafficEvent} from "./client";

let indexes:Promise<unknown>|undefined;
export async function openIncidentStore(){
  await dbConnect();
  // Production disables Mongoose autoIndex. Only create this collection's indexes.
  await (indexes??=NetworkIncident.createIndexes().catch((error:unknown)=>{indexes=undefined;throw error;}));
}
export async function deliverTransitions(events:TrafficEvent[],now:number){
  const node=process.env.GAME_HOST_NODE_ID||"primary";
  const recent=events.filter(e=>e.at>=now-86400 && e.at<=now+10);
  if(!recent.length)return;
  await openIncidentStore();
  const existing=new Set(await NetworkIncident.distinct("_id",{_id:{$in:recent.map(e=>eventKey(node,e))},delivered:true}));
  for(const e of recent){
    const _id=eventKey(node,e);
    if(existing.has(_id))continue;
    await NetworkIncident.updateOne({_id},{$setOnInsert:{node,game:e.game,room:e.key,kind:e.kind,
      version:e.version,level:e.level,active:e.active,pps:e.pps,filtered:e.filtered,reasons:e.reasons,
      at:new Date(e.at*1000)}},{upsert:true});
    if(["emergency","defensive","normal"].includes(e.level)&&now-e.at<900){
      const recovered=e.level==="normal";
      const title=recovered?"Server traffic returned to normal":e.kind==="node"?"Hosting node under pressure":"Unusual game server traffic";
      const send=async(userId:unknown,body:string,href:string)=>{
        const dedupeKey=["network",node,e.key,recovered?"clear":"alert",Math.floor(e.at/900)].join("/");
        await Notification.updateOne({userId,dedupeKey},{$setOnInsert:{userId,dedupeKey,type:"hosting_network",title,body,href}},{upsert:true});
      };
      const lastAlert=recovered?await NetworkIncident.findOne({node,room:e.key,level:{$in:["defensive","emergency","normal"]},
        at:{$gte:new Date((e.at-86400)*1000),$lt:new Date(e.at*1000)}}).sort({at:-1}).select("level"):null;
      const alertBefore=!recovered||(lastAlert&&lastAlert.level!=="normal");
      const admins=alertBefore?await User.find({role:"admin",disabled:{$ne:true}}).select("_id").lean():[];
      for(const a of admins)await send(a._id,[node,e.game,e.level,...e.reasons].filter(Boolean).join(" · "),"/admin/hosting");
      if(alertBefore&&e.kind==="customer"&&/^[a-f0-9]{24}$/.test(e.key)){
        const owner=(await CommunityServer.findOne({_id:e.key,ownerType:"user"}).select("ownerId"))?.ownerId;
        if(owner&&await NetworkPreference.exists({_id:String(owner)+"/"+e.key,notify:true}))
          await send(owner,recovered?"Traffic has settled.":e.active?"Temporary limits are active.":"We’re monitoring increased traffic.","/hosting/servers/"+e.key);
      }
    }
    await NetworkIncident.updateOne({_id},{$set:{delivered:true}});
  }
}
