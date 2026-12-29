import {matchClaim} from "./campaignMatchClaim.server";
import {descriptor,maps} from "./campaignValorantPlan";
export {planValorant} from "./campaignValorantPlan";
import {z} from "zod";
import {randomUUID} from "node:crypto";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import {fetchSeriesMatch} from "./campaignProvider.server";
import {seriesReader} from "./campaignReaders";
import {applyFinal,beginChapter,type Campaign} from "./campaign";
import type {Runner} from "./campaignAutomation";
import type {CampaignDocument} from "./campaignRepository";

export const shard=z.enum(["ap","br","eu","kr","latam","na"]);
// Safe to show to administrators. Never include a credential or redirect URL.
export function riotSetupIssue(){
  if(!process.env.RIOT_VAL_API_KEY?.trim())return "VALORANT production API key required";
  if(!process.env.RIOT_CLIENT_ID?.trim()||!process.env.RIOT_CLIENT_SECRET?.trim())return "Riot Sign On client credentials required";
  const redirect=process.env.RIOT_REDIRECT_URI;
  if(!redirect||!URL.canParse(redirect))return "Riot Sign On callback required";
  const url=new URL(redirect);
  if(url.protocol!=="https:"||redirect!==url.origin+"/api/auth/riot"||
      (process.env.VERCEL_ENV==="production"&&url.origin!=="https://playbound.club"))
    return "Check the registered HTTPS callback for /api/auth/riot";
  return null;
}
export function riotConfigured(){return riotSetupIssue()===null;}
type Link={_id:string;puuid:string;linkedAt:Date};
export async function riotLinks(){
  await dbConnect();
  return mongoose.connection.db!.collection<Link>("campaign_riot_links");
}
export async function linkedRoster(c:Campaign,at:number){
  const links=await riotLinks();
  const rows=await links.find({_id:{$in:c.players.map(p=>p.id)},linkedAt:{$lte:new Date(at)}}).toArray();
  if(rows.length!==10||new Set(rows.map(p=>p.puuid)).size!==10)return null;
  return c.players.map(p=>({account:rows.find(row=>row._id===p.id)!.puuid,id:p.id,team:p.team,side:p.team,bot:false}));
}

type Roster=NonNullable<Awaited<ReturnType<typeof linkedRoster>>>;
export async function scoreValorant(c:Campaign,roster:Roster,match:string,region:string,start:number,end:number,
  fetchResult=fetchSeriesMatch){
  const attempt=c.chapters[c.next].attempts.at(-1)!;
  const record=await fetchResult("valorant",match,region);
  if(record.kind!=="provider")throw Error("Expected a Riot match");
  const valid=z.object({matchInfo:z.object({gameVersion:z.string().trim().min(1).max(160).nullish(),provisioningFlowId:z.literal("CustomGame"),
    gameMode:z.literal("/Game/GameModes/Bomb/BombGameMode.BombGameMode_C"),isRanked:z.literal(false)})});
  const {matchInfo}=valid.parse(record.body);
  const reader=seriesReader(c,{roster,attempt,match,map:c.chapters[c.next].mapId,build:c.build,startedAfter:start,endedBy:end},async()=>record);
  const next=await applyFinal(c,reader,attempt);
  // Match API version and game build are distinct. Missing version data
  // must not promote the catalog to Verified.
  if(matchInfo.gameVersion)next.chapters[c.next].evidence!.observedBuild=matchInfo.gameVersion;
  return next;
}
async function recent(region:string,account:string,start:number){
  const url="https://"+shard.parse(region)+".api.riotgames.com/val/match/v1/matchlists/by-puuid/"+encodeURIComponent(account);
  const response=await fetch(url,{cache:"no-store",redirect:"error",headers:{"X-Riot-Token":process.env.RIOT_VAL_API_KEY!},signal:AbortSignal.timeout(7000)});
  if(!response.ok)throw Error("Riot match history unavailable");
  const {history}=z.object({history:z.array(z.object({matchId:z.string().uuid(),gameStartTimeMillis:z.number()}))}).parse(await response.json());
  const matches=history.filter(row=>row.gameStartTimeMillis>=start).sort((a,b)=>b.gameStartTimeMillis-a.gameStartTimeMillis);
  return [...new Set(matches.map(row=>row.matchId))].slice(0,3);
}

// No game host or emulated lobby. The exact ten linked accounts play on Riot.
export async function valorantTick(table:mongoose.mongo.Collection<CampaignDocument>,c:Campaign,r:Runner,
    now:number,actor?:{id:string;ready?:boolean},cancel=false){
  let val=r.valorant!;
  const me=c.players.find(p=>p.id===actor?.id);
  if(actor&&!me)throw Error("Campaign members only");
  const save=async(next=c)=>{
    const claim=next.next>c.next && await matchClaim(table,c.eventId,next.chapters[c.next].evidence!);
    const seq=r.seq++;
    const result=await table.updateOne({_id:c.eventId,"campaign.revision":c.revision,"runner.seq":seq},{$set:{runner:r,campaign:next},...(claim?{$addToSet:{providerMatchKeys:claim}}:{})});
    if(!result.matchedCount)throw Error("Campaign changed");
    c=next;
  };
  if(cancel&&!r.ended){r.ended=true;delete val.start;await save();}
  if(!r.ended&&Date.parse(c.chapters[c.next].startsAt)<=now){
    if(!val.start&&actor?.ready){
      // Concurrent check-ins must not overwrite each other. Retry only while
      // this chapter is still collecting players, never after reserving it.
      for(let tries=0;tries<10;tries++){
        if(!riotConfigured()||!(await linkedRoster(c,now)))throw Error("Riot links required");
        r.ready[actor.id]=now+15*60000;
        r.message=undefined;
        try{
          if(c.players.every(p=>r.ready[p.id]>now)){
            val.start=now;r.pollAt=now+60000;
            await save(beginChapter(c,randomUUID(),descriptor));
          }else await save();
          break;
        }catch(error){
          if((error as Error).message!=="Campaign changed"||tries===9)throw error;
          const fresh=await table.findOne({_id:c.eventId,"campaign.revision":c.revision,"campaign.next":c.next});
          if(!fresh?.runner?.valorant||fresh.runner.ended||fresh.runner.valorant.start)throw error;
          r=fresh.runner;val=r.valorant!;
        }
      }
    }
    if(val.start&&now>=r.pollAt){
      const began=val.start;
      r.pollAt=now+60000;
      await save();
      try{
        const seats=riotConfigured()?await linkedRoster(c,began):null;
        if(!seats||now-began>3*3600000){
          r.ready={};delete val.start;
          r.message="Session expired or consent changed. Link all accounts and ready up again.";
          await save();
        }else{
          const candidates=await recent(val.region,seats[0].account,began);
          let accepted:Campaign|undefined;
          for(const id of candidates){
            try{accepted=await scoreValorant(c,seats,id,val.region,began,now);break;}catch{ /* Different lobby, incomplete, or delayed. */ }
          }
          if(accepted){
            const fresh=await linkedRoster(c,began);
            if(!fresh || fresh.some((seat,i)=>seat.account!==seats[i].account))throw Error("Riot links required");
            delete val.start;r.ready={};r.ended=accepted.next===accepted.chapters.length;
            r.completionPending=r.ended;r.message=undefined;
            await save(accepted);
          }else{
            r.message="Waiting for the completed custom match on "+maps[c.next][0]+".";
            await save();
          }
        }
      }catch(error){
        // Never save the in-memory completion flags after a failed claim.
        if(!val.start || (error as Error).message==="Campaign changed")throw error;
        r.message="Checking Riot again in one minute.";await save();
      }
    }
  }
  const arrived=c.players.filter(p=>r.ready[p.id]>now).map(p=>p.name);
  const lobby=val.region.toUpperCase()+" · Team "+me?.team;
  return {done:!!r.ended,connect:undefined,view:actor?{next:c.next,complete:r.ended,scheduled:!!c.chapters[c.next]&&Date.parse(c.chapters[c.next].startsAt)>now,
    available:!!val.start,ready:r.ready[actor.id]>now,online:true,arrived,
    message:r.ended?"Campaign complete.":lobby+" · "+(r.message||(val.start?
      "Play "+maps[c.next][0]+" in a Standard custom game with the teams below. PlayBound checks for the result every minute.":
      arrived.length+" of 10 ready. Everyone must ready up within 15 minutes."))}:undefined};
}
