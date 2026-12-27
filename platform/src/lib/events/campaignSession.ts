import {campaignHost} from "@/lib/gameHost/client";
import PlatformEvent from "@/lib/models/PlatformEvent";
import Party from "@/lib/models/Party";
import {campaignTable} from "./campaignStore";
import {valorantTick} from "./valorant.server";
import {automation} from "./campaignAutomation";

export async function syncMission(eventId:string,actor?:{id:string;ready?:boolean;profile?:number;factoryName?:string;join?:boolean;highlights?:boolean;go?:boolean;alone?:boolean;finish?:"won"|"stop"}) {
  const table=await campaignTable();
  const event=await PlatformEvent.findOne({_id:eventId,eventType:"campaign"}).select("status").lean();
  if(!event)throw Error("No campaign event");
  const cancel=event.status==="cancelled";
  const online=await table.findOne({_id:eventId,"campaign.gameSlug":"valorant","runner.valorant":{$exists:true}});
  const update=online?.runner?await valorantTick(table,online.campaign,online.runner,Date.now(),actor,cancel):await automation(table,campaignHost).tick(eventId,Date.now(),actor,cancel);
  // The room goes back to being an ordinary party once there is nothing left to play.
  if(update.done)await Party.updateMany({"campaign.id":eventId},{$unset:{campaign:""}});
  if(!cancel){
    if(update.done){
      await PlatformEvent.updateOne({_id:eventId,status:{$nin:["completed","cancelled"]}},
        {$set:{status:"completed",endsAt:new Date()}});
      await table.updateOne({_id:eventId,"runner.completionPending":true},{$unset:{"runner.completionPending":""}});
    }
    else if(update.view?.available && event.status!=="live")await PlatformEvent.updateOne({_id:eventId,status:"published"},{$set:{status:"live"}});
  } else if (update.done) {
    await table.updateOne({_id:eventId,"runner.completionPending":true},{$unset:{"runner.completionPending":""}});
  }
  return update;
}

// Continue ingesting scores even if everybody closes the app after playing.
export async function sweepMissions(){
  if(process.env.PLAYBOUND_CAMPAIGN_ROOMS!=="1")return;
  const table=await campaignTable();
  const due=await table.find({$or:[{"runner.mission.order":{$exists:true}},{"runner.valorant.start":{$exists:true}},{"runner.completionPending":true}],"runner.pollAt":{$lte:Date.now()}},
    {projection:{_id:1}}).sort({"runner.pollAt":1}).limit(20).toArray();
  for(let i=0;i<due.length;i+=3)await Promise.all(due.slice(i,i+3).map(async row=>{
    try{await syncMission(row._id);}
    catch(err){if((err as Error).message!=="Campaign changed")console.warn("[campaign] Progress check deferred",row._id);}
  }));
}
