import {previewCampaign} from "@/lib/events/campaignPreview";
import {z} from "zod";
import {inPreview} from "@/lib/preview";
import {getFriendsUserId} from "@/lib/friendsAuth";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import PlatformEvent from "@/lib/models/PlatformEvent";
import EventRsvp from "@/lib/models/EventRsvp";
import {campaignTable} from "@/lib/events/campaignStore";
import {scheduleMissions} from "@/lib/events/campaignMissions";
import {campaignTemplate} from "@/lib/events/campaignTemplates";
import {newRunner} from "@/lib/events/campaignAutomation";
import {syncMission} from "@/lib/events/campaignSession";

const game=z.enum(["wolfenstein-enemy-territory","openra"]);
const command=z.union([
  z.object({action:z.literal("create"),game,days:z.union([z.literal(1),z.literal(7)])}).strict(),
  z.object({action:z.enum(["ready","progress","join"]),id:z.string().regex(/^[0-9a-f]{24}$/),profile:z.number().int().positive().max(2147483647).optional()}).strict()
]);
function respond(data:unknown,status=200){
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
const enabled=()=>inPreview("party")&&process.env.PLAYBOUND_CAMPAIGN_ROOMS==="1";
export async function GET(req:Request){
  const key=new URL(req.url).searchParams.get("preview");
  if(key!==null){
    const preview=previewCampaign(key);
    return preview ? respond(preview) : respond({error:"Unknown campaign."},404);
  }
  if(!inPreview("party"))return respond({enabled:false});
  const id=await getFriendsUserId(req);
  if(!id)return respond({enabled:false});
  const table=await campaignTable();
  const rows=await table.find({"campaign.players.id":id,$or:[{"runner.party":{$exists:true}},{"campaign.source":"local-demo"}]},
    {projection:{"campaign.name":1,"campaign.next":1,"campaign.template.key":1}}).sort({_id:-1}).limit(30).toArray();
  return respond({enabled:enabled(),items:rows.map(row=>({id:row._id,name:row.campaign.name+(row.campaign.template?.key==="northline-duel"?" · Duel":""),next:row.campaign.next}))});
}
export async function POST(req:Request){
  if(!enabled())return respond({error:"Campaign rooms are offline."},404);
  if(!req.headers.get("content-type")?.includes("application/json"))return respond({},415);
  const id=await getFriendsUserId(req);
  if(!id)return respond({error:"Sign in to join a campaign."},401);
  const parsed=command.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return respond({error:"Invalid mission request."},400);
  const input=parsed.data;
  const table=await campaignTable();
  if(input.action!=="create"){
    if(!await table.findOne({_id:input.id,"campaign.players.id":id,"runner.party":{$exists:true}},{projection:{_id:1}}))
      return respond({error:"This mission is for the original squads."},403);
    try{
      const result=await syncMission(input.id,{id,profile:input.profile,ready:input.action==="ready",join:input.action==="join"});
      return respond({...result.view,connect:result.connect});
    }catch(err){
      return respond({error:(err as Error).message==="Use two different OpenRA profiles"?
        "Each commander needs their own OpenRA profile number.":"Campaign changed. Refreshing…"},409);
    }
  }
  const party=await Party.findOne({leaderId:id,gameSlug:input.game,status:{$in:["forming","ready"]}}).select("members.userId editionSlug openRaMod").lean();
  if(!party||(input.game==="openra"&&party.openRaMod&&party.openRaMod!=="ra")||!["","base","official",...(input.game==="openra"?["ra","red-alert"]:["et-legacy"])].includes(party.editionSlug||""))
    return respond({error:"Lead a party for this game first. Select Red Alert or ET: Legacy."},409);
  const key=String(party._id);
  const ids=[...new Set([id,...party.members.map((m:{userId:unknown})=>String(m.userId))])];
  const limit=input.game==="openra"?2:6;
  if(ids.length<2||ids.length>limit)return respond({error:limit===2?"OpenRA needs exactly two signed-in players.":"Bring two to six signed-in players."},409);
  const users=await User.find({_id:{$in:ids}}).select("username").lean();
  const players=ids.map(uid=>({id:uid,name:users.find(u=>String(u._id)===uid)?.username||""}));
  if(players.some(p=>!p.name))return respond({error:"Each player needs a PlayBound account."},409);
  const now=new Date();
  const campaign=scheduleMissions(input.game,key,id,players,now,input.days);
  const template=campaignTemplate(input.game,campaign.editionSlug,campaign.template);
  const previous=await table.findOneAndUpdate({_id:key},{$setOnInsert:{campaign,runner:newRunner(key)}},{upsert:true,returnDocument:"after"});
  if(!previous||previous.campaign.gameSlug!==input.game||previous.campaign.organizerId!==id)return respond({error:"This party already has a different campaign."},409);
  const saved=previous.campaign;
  await PlatformEvent.updateOne({_id:key,eventType:"campaign",organizerId:id},{$setOnInsert:{
    title:saved.name,eventType:"campaign",managedCampaign:true,description:template.summary,gameSlug:saved.gameSlug,editionSlug:saved.editionSlug,
    organizerId:id,hostType:"community",startsAt:new Date(saved.chapters[0].startsAt),
    endsAt:new Date(Date.parse(saved.chapters[4].startsAt)+86400000),publishedAt:now,
    visibility:"unlisted",status:"published",maxParticipants:limit
  }},{upsert:true});
  await Promise.all(saved.players.filter(p=>!p.bot).map(p=>EventRsvp.updateOne(
    {eventId:key,userId:p.id},{$setOnInsert:{status:"going"}},{upsert:true})));
  return respond({id:key});
}
