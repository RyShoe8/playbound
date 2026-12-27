import {previewCampaign} from "@/lib/events/campaignPreview";
import {z} from "zod";
import {inPreview} from "@/lib/preview";
import {getFriendsUserId} from "@/lib/friendsAuth";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import PlatformEvent from "@/lib/models/PlatformEvent";
import EventRsvp from "@/lib/models/EventRsvp";
import {campaignTable} from "@/lib/events/campaignStore";
import {applyMissionSchedule, scheduleMissions} from "@/lib/events/campaignMissions";
import {campaignTemplate} from "@/lib/events/campaignTemplates";
import {newRunner} from "@/lib/events/campaignAutomation";
import {syncMission} from "@/lib/events/campaignSession";

import {guestSoloGames, openCampaigns, siteRoomsEnabled} from "@/lib/events/campaignAvailability.server";
import {linkedRoster,planValorant,riotConfigured,shard} from "@/lib/events/valorant.server";
import {coopPlan,factoryName} from "@/lib/events/campaignCoop";
import {missions} from "../../../../public/library-owned/campaignSamples.mjs";
import {startSolo} from "@/lib/events/campaignSolo.server";
import {campaignInvite,enterCampaign} from "@/lib/events/campaignJoin.server";
import {campaignNext,openRoom,openSearchRoom,planMission,planSearch,recordChoice} from "@/lib/events/campaignNext.server";
import {validTimezone} from "@/lib/events/time";
const campaignId=z.string().regex(/^[0-9a-f]{24}$/);
const game=z.enum(["wolfenstein-enemy-territory","openra","factorio","mindustry","valorant","battle-for-wesnoth","freedoom"]);
// Without a key it is the campaign PlayBound wrote for that game.
const campaign=z.string().regex(/^[a-z0-9-]{1,64}$/).optional();
const usual=z.object({timezone:z.string().max(80).refine(validTimezone),day:z.number().int().min(0).max(6),startMinute:z.number().int().min(0).max(1439)}).strict().optional();
const command=z.union([
  z.object({action:z.literal("next"),id:campaignId}).strict(),
  z.object({action:z.literal("plan"),id:campaignId,startsAt:z.string().datetime(),usual}).strict(),
  z.object({action:z.literal("plan"),game,campaign,startsAt:z.string().datetime(),usual}).strict(),
  z.object({action:z.literal("room"),id:campaignId}).strict(),
  z.object({action:z.literal("room"),game,campaign}).strict(),
  z.object({action:z.literal("go"),id:campaignId}).strict(),
  z.object({action:z.literal("solo"),game,campaign}).strict(),
  z.object({action:z.literal("create"),game,campaign,region:shard.optional(),days:z.union([z.literal(1),z.literal(7)]).optional(),schedule:z.array(z.string().datetime().nullable()).min(1).max(64).optional()}).strict(),
  z.object({action:z.literal("finish"),id:campaignId,/** The crew won the last battle. Otherwise the room just closes. */won:z.boolean()}).strict(),
  z.object({action:z.literal("invite"),id:campaignId,friendId:campaignId.optional()}).strict(),
  z.object({action:z.literal("enter"),id:campaignId,code:z.string().regex(/^[0-9a-f]{24}$/)}).strict(),
  z.object({action:z.enum(["ready","progress","join"]),id:campaignId,/** Start with whoever is ready. */go:z.boolean().optional(),highlights:z.boolean().optional(),factoryName:z.string().trim().regex(factoryName).optional(),profile:z.number().int().positive().max(2147483647).optional()}).strict()
]);
function respond(data:unknown,status=200){
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
export async function GET(req:Request){
  const key=new URL(req.url).searchParams.get("preview");
  if(key!==null){
    const preview=previewCampaign(key);
    return preview ? respond(preview) : respond({error:"Unknown campaign."},404);
  }
  if(!inPreview("party"))return respond({enabled:false});
  const id=await getFriendsUserId(req);
  // Tell a guest that signing in is what is missing, not the rooms.
  if(!id)return respond({enabled:false,signIn:siteRoomsEnabled(),...await guestSoloGames().then(open=>({solo:open.games,keys:{startable:[],solo:open.keys}}))});
  const table=await campaignTable();
  const rows=await table.find({"campaign.players.id":id,$or:[{"runner.party":{$exists:true}},{"campaign.source":"local-demo"}]},
    {projection:{"campaign.name":1,"campaign.gameSlug":1,"campaign.next":1,"campaign.template.key":1,"campaign.chapters.mapId":1}}).sort({_id:-1}).limit(30).toArray();
  const {startable,solo,keys}=await openCampaigns();
  return respond({enabled:keys.startable.length>0,startable,solo,keys,valorant:startable.includes("valorant"),items:rows.map(row=>({id:row._id,total:row.campaign.chapters.length,name:row.campaign.name+(row.campaign.template?.key==="northline-duel"?" · Duel":""),next:row.campaign.next,game:row.campaign.gameSlug}))});
}
export async function POST(req:Request){
  if(!siteRoomsEnabled())return respond({error:"Campaign rooms are offline."},404);
  if(!req.headers.get("content-type")?.includes("application/json"))return respond({},415);
  const id=await getFriendsUserId(req);
  if(!id)return respond({error:"Sign in to join a campaign."},401);
  const parsed=command.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return respond({error:"Invalid mission request."},400);
  const input=parsed.data;
  const table=await campaignTable();
  const card="game" in input?missions.find(m=>input.campaign?m.key===input.campaign&&m.slug===input.game:m.slug===input.game&&!m.library):undefined;
  if("game" in input&&!card)return respond({error:"Unknown campaign."},400);
  const key=card?.library?card.key:undefined;
  if(input.action==="solo"){
    if(!(await openCampaigns()).keys.solo.includes(card!.key))
      return respond({error:"This campaign isn’t open for one player right now."},409);
    const run=await startSolo(input.game,id,new Date(),key);
    return respond(run,"error" in run?409:200);
  }
  if(input.action==="invite"||input.action==="enter"){
    const done=input.action==="invite"?await campaignInvite(input.id,id,input.friendId):await enterCampaign(input.id,input.code,id);
    return "error" in done?respond({error:done.error},done.status):respond(done);
  }
  if(input.action==="next"||input.action==="plan"||input.action==="room"||input.action==="go"){
    if(!("id" in input)&&!(await openCampaigns()).keys.startable.includes(card!.key))
      return respond({error:"This campaign isn’t accepting new groups right now."},409);
    if(input.action==="go"){
      await recordChoice(input.id,id,"go");
      return respond({ok:true});
    }
    const done=input.action==="next"?await campaignNext(input.id,id):
      input.action==="plan"?await ("id" in input?planMission(input.id,id,input.startsAt,input.usual):planSearch(input.game,id,input.startsAt,input.usual,Date.now(),key)):
      await ("id" in input?openRoom(input.id,id):openSearchRoom(input.game,id,key));
    if("error" in done)return respond({error:done.error},done.status);
    return respond("party" in done?{partyId:done.party.id}:done);
  }
  if(input.action!=="create"){
    const mine=await table.findOne({_id:input.id,"campaign.players.id":id,"runner.party":{$exists:true}},{projection:{"campaign.gameSlug":1,"campaign.template.key":1}});
    if(!mine)
      return respond({error:"This campaign is for the players who started it."},403);
    try{
      if(input.action==="finish"){
        const result=await syncMission(input.id,{id,finish:input.won?"won":"stop"});
        return respond(result.view);
      }
      const result=await syncMission(input.id,{id,profile:input.profile,highlights:input.highlights,factoryName:input.factoryName,ready:input.action==="ready",go:input.action==="ready"&&input.go===true,alone:input.go===true&&(await guestSoloGames()).keys.includes(mine.campaign.template.key),join:input.action==="join"});
      return respond({...result.view,connect:result.connect});
    }catch(err){
      const msg=(err as Error).message;
      if(msg==="Needs a teammate")return respond({error:"This one needs at least two people ready."},409);
      if(msg==="Finish the battle first")return respond({error:"PlayBound hasn’t seen the last battle end yet. Try again in a minute."},409);
      if(msg==="Riot links required")return respond({error:"All ten players must link their Riot accounts first."},409);
      if(msg==="Enter different Factorio usernames")return respond({error:"Use the exact Factorio username for each player, with no duplicates."},409);
      return respond({error:msg==="Use two different OpenRA profiles"?
        "Each player needs their own OpenRA profile number.":"Campaign changed. Refreshing…"},409);
    }
  }
  if(!(await openCampaigns()).keys.startable.includes(card!.key))
    return respond({error:"This campaign isn’t accepting new groups right now."},409);
  const val=input.game==="valorant";
  if(val&&(!riotConfigured()||!input.region))return respond({error:"VALORANT linking or region unavailable."},409);
  const plan=coopPlan(input.game,key);
  const party=await Party.findOne({leaderId:id,gameSlug:input.game,status:{$in:["forming","ready"]}}).select("members.userId editionSlug openRaMod").lean();
  if(!party||(input.game==="openra"&&party.openRaMod&&party.openRaMod!=="ra")||!key&&!["","base","official",...(input.game==="openra"?["ra","red-alert"]:input.game==="wolfenstein-enemy-territory"?["et-legacy"]:[])].includes(party.editionSlug||""))
    return respond({error:"Lead a party for this game and select its supported edition."},409);
  const partyId=String(party._id);
  const ids=[...new Set([id,...party.members.map((m:{userId:unknown})=>String(m.userId))])];
  const limit=val?10:plan?plan.size:input.game==="openra"?2:6;
  if(val&&ids.length!==10)return respond({error:"Bring ten linked players for a 5v5 custom game."},409);
  if(ids.length<2||ids.length>limit)return respond({error:limit===2?(input.game==="openra"?"OpenRA":"This campaign")+" needs exactly two signed-in players.":"Bring two to "+["","","two","three","four","five","six"][limit]+" signed-in players."},409);
  const users=await User.find({_id:{$in:ids}}).select("username").lean();
  const players=ids.map(uid=>({id:uid,name:users.find(u=>String(u._id)===uid)?.username||""}));
  if(players.some(p=>!p.name))return respond({error:"Each player needs a PlayBound account."},409);
  const now=new Date();
  // Keep legacy day intervals. New campaigns only gate missions the party explicitly dated.
  const campaign=val?planValorant(partyId,id,players,now,input.days??1):scheduleMissions(input.game,partyId,id,players,now,input.days??1,key);
  if((input.days !== undefined && input.schedule !== undefined) ||
     (input.days === undefined && !applyMissionSchedule(campaign,input.schedule,now)))
    return respond({error:"Put any dates you choose in order. You can leave dates blank."},400);
  if(val&&!(await linkedRoster(campaign,+now)))return respond({error:"All ten players must link Riot accounts at /events/riot."},409);
  const runner=newRunner(partyId);
  if(val)runner.valorant={region:input.region!};
  const template=campaignTemplate(input.game,campaign.editionSlug,campaign.template);
  const previous=await table.findOneAndUpdate({_id:partyId},{$setOnInsert:{campaign,runner}},{upsert:true,returnDocument:"after"});
  if(!previous||previous.campaign.gameSlug!==input.game||previous.campaign.template.key!==campaign.template.key||previous.campaign.organizerId!==id)return respond({error:"This party already has a different campaign."},409);
  const saved=previous.campaign;
  await PlatformEvent.updateOne({_id:partyId,eventType:"campaign",organizerId:id},{$setOnInsert:{
    title:saved.name,eventType:"campaign",managedCampaign:true,description:template.summary,gameSlug:saved.gameSlug,editionSlug:saved.editionSlug,
    organizerId:id,hostType:"community",startsAt:new Date(saved.chapters[0].startsAt),
    endsAt:null,publishedAt:now,
    visibility:"unlisted",status:"published",maxParticipants:limit
  }},{upsert:true});
  await Promise.all(saved.players.filter(p=>!p.bot).map(p=>EventRsvp.updateOne(
    {eventId:partyId,userId:p.id},{$setOnInsert:{status:"going"}},{upsert:true})));
  // The room the group is in follows its new campaign.
  await Party.updateOne({_id:party._id,campaign:{$exists:true}},{$set:{campaign:{id:partyId}}});
  return respond({id:partyId});
}
