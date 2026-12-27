import {coopOrder,coopPlan,coopReader,factoryName,libraryReader,type LibraryReport} from "./campaignCoop";
import {keepsPlaying,libraryCampaign} from "./campaignLibrary";
import {randomBytes} from "node:crypto";
import {pilot,eligible,type RecapTicket} from "./recapPolicy";
import type { mongo } from "mongoose";
import {applyFinal,beginChapter,type Campaign} from "./campaign";
import type {CampaignDocument} from "./campaignRepository";
import {etReader,manifest,missionReader} from "./campaignMissions";
import {duelReader} from "./openraReplay";
import type {campaignHost} from "../gameHost/client";

type Host=typeof campaignHost;
type Order=Omit<Parameters<Host>[0],"action">;
export type Runner={
  party:string;
  /** The one player of a solo run. */
  solo?:string;
  valorant?:{region:string;start?:number};factoryNames?:Record<string,string>;seq:number;profiles:Record<string,number>;ready:Record<string,number>;
  /** Who is playing this mission. Missing on missions started before people could join later. */
  mission?:{crew?:string[];order:Order;began:number;host?:string;port?:number;stop?:boolean;
    /** This mission's own attempt, once the room has carried on from an earlier mission. */
    attempt?:string;
    /** When the room opened. */
    opened?:number;
    /** The last battle ended and the crew still has to say whether they won it. */
    ask?:LibraryReport};
  highlights?:Record<string,boolean>;
  pollAt:number;message?:string;ended?:boolean;completionPending?:boolean;
};
export function newRunner(party:string):Runner{return {party,seq:0,profiles:{},ready:{},pollAt:0};}

const plansOf=(c:Campaign)=>coopPlan(c.gameSlug,c.template.key);
/** Co-op missions start for everyone, or for whoever is ready when one of them says to go. */
function readyCrew(c:Campaign,runner:Runner,now:number,go=false){
  const crew=c.players.filter(p=>runner.ready[p.id]>now);
  return crew.length>=(plansOf(c)?.min??1)&&(go||crew.length===c.players.length)?crew:null;
}
const crewOf=(c:Campaign,mission?:Runner["mission"])=>mission?.crew?c.players.filter(p=>mission.crew!.includes(p.id)):c.players;
function missions(c:Campaign,runner:Runner,now:number,go=false):Order|null {
  const plan=manifest(c.gameSlug,c.template.key);
  const ch=c.chapters[c.next];
  if(!ch || Date.parse(ch.startsAt)>now)return null;
  if(plansOf(c)){
    const crew=readyCrew(c,runner,now,go);
    return crew&&coopOrder(c,runner.factoryNames??{},crew);
  }
  if(ch.mapId!==plan.maps[c.next] || c.template.key!==plan.template.key || c.players.length!==plan.size ||
     c.players.some((p,i)=>p.team!==plan.teams[i%2]))throw Error("Campaign plan has changed");
  if(new Set(c.players.filter(p=>!p.bot && runner.ready[p.id]>now).map(p=>p.team)).size!==2)return null;
  const seats=c.players.map(p=>plan.size===2?runner.profiles[p.id]:p.bot?null:randomBytes(16).toString("hex"));
  if(plan.size===2 && (!seats.every(Number.isSafeInteger)||seats[0]===seats[1]))throw Error("Use two different OpenRA profiles");
  return {gameSlug:c.gameSlug,attempt:randomBytes(16).toString("hex"),map:ch.mapId,build:c.build,seats,
    ...(eligible(c,runner.highlights)?{recapEvent:c.eventId}:{})};
}
/** Wesnoth has no way to open a campaign for players from outside the game. */
function wesnothSteps(c:Campaign,card:NonNullable<ReturnType<typeof libraryCampaign>>,host:string){
  return c.next?host+" loads your last save of "+card.title+" in the Wesnoth lobby. Everyone else joins it.":
    host+" creates the game in the Wesnoth lobby and picks "+card.title+". Everyone else joins it.";
}
export function runnerView(c:Campaign,r:Runner,id:string,now:number){
  const me=c.players.findIndex(p=>p.id===id&&!p.bot);
  if(me===-1)throw Error("Campaign members only");
  const m=r.mission;
  const seat=crewOf(c,m).findIndex(p=>p.id===id);
  const plan=plansOf(c),coop=!!plan,library=plan?.library;
  const waiting=coop&&!m?c.players.filter(p=>!(r.ready[p.id]>now)).map(p=>p.name):[];
  return {...(m&&seat===-1?{sittingOut:true}:{}),...(waiting.length?{waiting}:{}),
    ...(coop&&!m&&!r.ended&&c.next<c.chapters.length&&c.organizerId===id&&c.players.length<plan!.size?{canInvite:true}:{}),
    ...(library&&c.players.length<library.min?{needs:library.min}:{}),
    ...(library&&m?.port&&!m.stop&&seat>=0?{canStop:true,...(m.ask?{ask:c.chapters[c.next].name}:{}),
      ...(c.gameSlug==="battle-for-wesnoth"?{how:wesnothSteps(c,library,crewOf(c,m)[0].name)}:{})}:{}),
    people:c.players.length,next:c.next,solo:c.players.length===1,revision:c.revision,complete:r.ended||c.next===c.chapters.length,
    ...(pilot(c)?{offerHighlights:true}:{}),
    needsName:c.gameSlug==="factorio"&&!r.factoryNames?.[id],
    seatCode:c.gameSlug==="mindustry"&&m?.port&&!m.stop&&seat>=0?m.order.seats[seat]:undefined,needsProfile:c.gameSlug==="openra"&&!r.profiles[id],
    ready:r.ready[id]>now,starting:!!m&&!m.port&&!m.stop,available:!!m?.port&&!m.stop&&seat>=0,
    scheduled:!!c.chapters[c.next]&&Date.parse(c.chapters[c.next].startsAt)>now,
    message:r.message,arrived:c.players.filter(p=>!p.bot&&r.ready[p.id]>now).map(p=>p.name)};
}

/** What the launcher needs besides the address: a name, a password, or the add-ons the campaign is made of. */
function joinLibrary(c:Campaign,seat:number|string|null){
  const card=libraryCampaign(c.template.key)!;
  return {campaign:card.key,
    ...(c.gameSlug==="battle-for-wesnoth"?{name:seat,addons:[...card.needs.map(n=>n.id),...(card.addon?[card.addon]:[])]}:
      c.gameSlug==="freedoom"?{password:seat}:{})};
}

// An attempt is committed before contacting the game host. Every retry uses
// the same key. A terminal result and the obligation to stop that room are
// committed together, even if a web process exits during cleanup.
export function automation(table:mongo.Collection<CampaignDocument>,host:Host){
  async function tick(eventId:string,now:number,actor?:{id:string;ready?:boolean;profile?:number;factoryName?:string;join?:boolean;highlights?:boolean;go?:boolean;alone?:boolean;finish?:"won"|"stop"},cancel=false){
    async function load(){
      const d=await table.findOne({_id:eventId});
      if(!d?.runner)throw Error("Not a scheduled campaign");
      return {c:d.campaign,r:d.runner};
    }
    const {c:initial,r}=await load();
    let c=initial;
    async function save(next=c,readyWrite=false,ticket?:RecapTicket) {
      const seq=r.seq++;
      // A disconnected writer cannot tell whether Mongo already committed.
      // Re-read on the next tick instead of overwriting a possibly newer score.
      const change=await table.updateOne({_id:eventId,"campaign.revision":c.revision,"runner.seq":seq},
        {$set:{runner:r,campaign:next,...(ticket?{["videoRequests."+ticket.chapter]:ticket}:{})}}).catch(()=>null);
      if(!change?.matchedCount)throw Object.assign(Error("Campaign changed"),{readyWrite});
      c=next;
    }
    const member=actor && c.players.find(p=>p.id===actor.id&&!p.bot);
    if(actor&&!member)throw Error("Campaign members only");
    if(cancel&&!r.ended){
      r.ended=true;
      if(r.mission)r.mission.stop=true;
      r.pollAt=0;
      await save();
    }
    if(actor?.ready && !r.mission && !r.ended && c.chapters[c.next] && Date.parse(c.chapters[c.next].startsAt)<=now){
      if(c.gameSlug==="factorio"){
        const names=r.factoryNames??={};
        const name=actor.factoryName||names[actor.id];
        if(!name||!factoryName.test(name)||Object.entries(names).some(([uid,n])=>uid!==actor.id&&name.toLowerCase()===n.toLowerCase()))
          throw Error("Enter different Factorio usernames");
        names[actor.id]=name;
      }
      if(c.gameSlug==="openra"){
        const profile=actor.profile??r.profiles[actor.id];
        if(!Number.isSafeInteger(profile)||profile<=0||profile>2147483647||
          Object.entries(r.profiles).some(([id,p])=>p===profile&&id!==actor.id))throw Error("Use two different OpenRA profiles");
        r.profiles[actor.id]=profile;
      }
      if(pilot(c))(r.highlights??={})[actor.id]=actor.highlights===true;
      r.ready[actor.id]=now+15*60000;
      r.message=undefined;
    }
    if(!r.mission&&!r.ended){
      const go=!!actor?.go&&r.ready[actor.id]>now;
      const order=missions(c,r,now,go);
      if(order){
        const coop=plansOf(c)?readyCrew(c,r,now,go)!:undefined;
        // One person alone in a group campaign needs a game server that allows it.
        if(coop?.length===1&&c.players.length>1&&!actor?.alone)throw Error("Needs a teammate");
        r.mission={order,began:now,...(coop?{crew:coop.map(p=>p.id)}:{})};
        r.pollAt=0;
        await save(beginChapter(c,order.attempt,missionReader(c.gameSlug,c.template.key)),true);
      } else if(actor?.ready && r.ready[actor.id] > now) await save(c,true);
    }
    // Someone in the crew says how the last battle went, or closes the room for tonight.
    if(actor?.finish&&r.mission?.port&&!r.mission.stop&&plansOf(c)?.library&&crewOf(c,r.mission).some(p=>p.id===actor.id)){
      const mission=r.mission;
      if(actor.finish==="won"){
        if(!mission.ask)throw Error("Finish the battle first");
        const id=mission.attempt??mission.order.attempt;
        const next=await applyFinal(c,libraryReader(c,mission.order,mission.ask,mission.opened??mission.began,now,crewOf(c,mission),id,true),id,crewOf(c,mission).map(p=>p.id));
        mission.stop=true;
        r.ended=next.next===next.chapters.length;
        r.completionPending=r.ended;
        r.message=undefined;
        r.pollAt=0;
        await save(next);
      }else{
        mission.stop=true;
        r.message=c.gameSlug==="battle-for-wesnoth"?"Room closed. Ready up another night and load your last save.":"Room closed. Ready up again to play this mission.";
        r.pollAt=0;
        await save();
      }
    }
    if(r.mission && r.pollAt<=now) {
      const mission=r.mission;
      const {order,began}=mission;
      // Cold provisioning can include a server download. Let the host's
      // request deadline expire before a second worker retries that start.
      r.pollAt=now+(!mission.port&&!mission.stop?310000:60000);
      await save();
      try {
        const library=plansOf(c)?.library;
        const expired=now-began>(library?4*3600000:order.seats.length===1?90*60000:3*3600000);
        if(!mission.stop && !mission.port && expired){
          mission.stop=true;
          r.message="The room timed out. Ready up again to replay this mission.";
        }
        if(!mission.stop && !mission.port){
          const room=await host({...order,action:"start"});
          if(!room.host || !Number.isInteger(room.port)||room.port<1||room.port>65535)throw Error("Room unavailable");
          mission.host=room.host;
          mission.port=room.port;
          r.pollAt=now+10000;
          r.message=undefined;
          await save();
        } else if(!mission.stop){
          const snapshot=await host({...order,action:"progress"});
          const report=snapshot.report as (Partial<LibraryReport>&{waiting?:string})|null|undefined;
          if(library&&report?.waiting){
            r.message="Wesnoth shows different player names. Everyone should join from the PlayBound launcher.";
            r.pollAt=now+30000;
            await save();
          }else if(library&&report?.ended&&!expired){
            mission.ask=report as LibraryReport;
            r.message=undefined;
            r.pollAt=now+60000;
            await save();
          }else if(snapshot.report&&!report?.ended){
            let next:Campaign|undefined;
            const id=mission.attempt??order.attempt;
            try{
              const reader=library?libraryReader(c,order,snapshot.report,mission.opened??began,now,crewOf(c,mission),id):plansOf(c)?coopReader(c,order,snapshot.report,began,now,crewOf(c,mission)):c.gameSlug==="openra"?
                duelReader(snapshot.report,order.attempt,order.map,c.players.map(p=>({...p,profile:r.profiles[p.id]})),began,now):
                etReader(c,snapshot.report,began,now);
              next=await applyFinal(c,reader,id,crewOf(c,mission).map(p=>p.id));
            }catch{
              r.message="Couldn’t verify this result. The score is unchanged. Replay this mission.";
            }
            const following=next?.chapters[next.next];
            // The game is already loading the next mission, so the crew keeps its room.
            if(next&&following&&library&&keepsPlaying(c.gameSlug)&&snapshot.running&&Date.parse(following.startsAt)<=now){
              const attempt=randomBytes(16).toString("hex");
              r.mission={crew:mission.crew,host:mission.host,port:mission.port,began:now,opened:mission.opened??began,attempt,
                order:{...order,map:following.mapId,from:report!.next??0}};
              r.message=undefined;
              r.pollAt=now+10000;
              await save(beginChapter(next,attempt,missionReader(c.gameSlug,c.template.key)));
              return finish();
            }
            mission.stop=true;
            if(next){
              r.ended=next.next===next.chapters.length;
              r.completionPending=r.ended;
              r.message=undefined;
              const evidence=next.chapters[c.next]?.evidence;
              // A durable request in the same compare-and-set as the score. No media I/O here.
              const ticket:RecapTicket|undefined=order.recapEvent===eventId && evidence && eligible(c,r.highlights)
                ? {event:eventId,chapter:c.next,attempt:order.attempt,match:evidence.matchId,created:now,version:1}
                : undefined;
              await save(next,false,ticket);
            }
          } else if(!snapshot.running || expired){
            mission.stop=true;
            r.message=expired?"The room timed out. Ready up again to replay this mission.":
              "The room closed before the match finished. Replay this mission.";
          } else {
            delete mission.ask;
            r.message=undefined;
            r.pollAt=now+10000;
            await save();
          }
        }
        if(mission.stop){
          await save();
          await host({...order,action:"stop"});
          delete r.mission;
          if(r.completionPending)r.pollAt=0;
          r.ready={};
          delete r.highlights;
          delete r.factoryNames;
          await save();
        }
      }catch(error){
        if((error as Error).message==="Campaign changed")throw error;
        r.message="Reconnecting to the campaign server. Progress is saved.";
        r.pollAt=now+30000;
        await save();
      }
    }
    return finish();
    function finish(){
    const m=r.mission;
    const seat=crewOf(c,m).findIndex(p=>p.id===actor?.id);
    const connect=actor?.join&&seat>=0&&m?.port&&!m.stop&&!r.ended?{
      host:m.host,port:m.port,gameSlug:c.gameSlug,editionSlug:c.editionSlug,
      ...(plansOf(c)?.library?joinLibrary(c,m.order.seats[seat]):plansOf(c)?{}:c.gameSlug==="openra"?{mod:"ra"}:{ticket:m.order.seats[seat]})
    }:undefined;
    return {done:!!r.ended&&!r.mission,connect,view:actor?runnerView(c,r,actor.id,now):undefined};
    }
  }
  return {async tick(...args:Parameters<typeof tick>){
    // Both sides can ready up on the same frame. Merge only their ready
    // intents into the latest document. Never replay a result or join command.
    try {return await tick(...args);}
    catch(error){
      if(!args[2]?.ready || !(error as {readyWrite?:boolean}).readyWrite) throw error;
      return tick(...args);
    }
  }};
}
