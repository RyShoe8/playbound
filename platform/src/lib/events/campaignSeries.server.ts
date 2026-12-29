import type { mongo } from "mongoose";
import { beginChapter, planFromTemplate, type Campaign, type ResultReader } from "./campaign";
import { campaignRepository, type CampaignDocument } from "./campaignRepository";
import { seriesReader, type Binding, type Recording } from "./campaignReaders";
import { seriesTemplates, type SeriesGame, type Goal } from "./campaignFormats";
import { fetchSeriesMatch } from "./campaignProvider.server";
import { checkHostReservation, readHostFinal, type HostReader, type HostRoom } from "./campaignHosted.server";
import { kartSlug,kartTrack } from "./campaignKart.server";
import { gesMap,gesSlug } from "./campaignGoldenEye.server";
import { dayzMap,dayzGoals } from "./campaignDayZ.server";

type Fixture = {mapId:string; startsAt:string; briefing?:string; goal?:Goal};
type Series = {
  eventId:string; organizerId:string; gameSlug:SeriesGame; editionSlug:string; build:string;
  players:Campaign["players"]; schedule:Fixture[];
};
export type Reservation = Omit<Binding,"goal"|"endedBy"> & { region?:string; host?:HostRoom };
function descriptor(c: Pick<Campaign,"gameSlug"|"editionSlug"|"build">):ResultReader{
  return {gameSlug:c.gameSlug,editionSlug:c.editionSlug,build:c.build,source:"series-"+c.gameSlug+"-v1",
    async readFinal(){throw Error("A reserved result is required");}};
}

// Trusted server callers only. No public endpoint accepts identities, scores
// or a provider credential. Keep reservations out of player-facing responses.
export function campaignSeries(table:mongo.Collection<CampaignDocument>,
  resolveAccount?:(game:string,userId:string)=>Promise<string|null>, readHost?:HostReader){
  const repo=campaignRepository(table);
  async function load(id:string){
    const d=await table.findOne({_id:id});
    if(!d?.series||d.runner)throw Error("Unknown series");
    return {c:d.campaign,series:d.series};
  }
  return {
    async create(input:Series){
      const t=seriesTemplates.find(t=>t.gameSlug===input.gameSlug&&t.editions.includes(input.editionSlug));
      if(!t||!input.players.some(p=>p.id===input.organizerId&&!p.bot))throw Error("Unsupported series or organizer");
      const humans=input.players.every(p=>!p.bot);
      const teams=new Set(input.players.map(p=>p.team)).size;
      if(input.gameSlug==="minecraft"){
        const goals=["minecraft:story/mine_stone","minecraft:story/smelt_iron","minecraft:story/mine_diamond"];
        const world=input.schedule[0]?.goal?.world;
        if(!humans || teams!==1 || !world || input.schedule.length!==goals.length ||
          input.schedule.some(({goal},i)=>goal?.world!==world || goal.objective!==goals[i] ||
            goal.target!==input.players.length || !Number.isInteger(goal.baseline) ||
            (goal.baseline??-1)<0 || (goal.baseline??-1)>=input.players.length))
          throw Error("Choose three Java advancements in order on one world and include every miner in the target");
      }
      if(input.gameSlug==="total-annihilation-commander-pack" && (!humans || teams!==2 || input.players.length!==2))
        throw Error("Choose two human commanders on opposing sides");
      if(input.gameSlug==="star-wars-jedi-knight-jedi-academy" && (!humans || input.players.length>32 || teams!==2))
        throw Error("Choose two human squads for OpenJK team play");
      if(input.gameSlug==="dayz" && (input.players.some(p=>p.bot) || input.players.length>12 ||
        new Set(input.players.map(p=>p.team)).size!==1 || input.schedule.length!==dayzGoals.length ||
        input.schedule.some((s,i)=>s.mapId!==dayzMap || s.goal?.objective!==dayzGoals[i])))
        throw Error("Choose one DayZ squad and the three timed Chernarus objectives in order");
      if(input.gameSlug===kartSlug && (input.build!=="1.6" || input.players.length>16 || input.players.some(p=>p.bot) ||
        new Set(input.players.map(p=>p.team)).size!==input.players.length || input.schedule.some(s=>!kartTrack.test(s.mapId))))
        throw Error("Choose SRB2Kart 1.6 race tracks and a separate place for each driver");
      if(input.gameSlug==="no-more-room-in-hell" && input.schedule.some(s=>!/^nmo_[a-z0-9_-]+$/i.test(s.mapId) || (s.goal && s.goal.objective!=="extract")))
        throw Error("Choose objective maps with extraction for this series");
      if(input.gameSlug==="unreal-tournament" && (input.build!=="469" || teams!==2 || !humans ||
        input.players.length>16 || input.schedule.some(s=>!/^CTF-[a-z0-9_\[\]-]+$/i.test(s.mapId))))
        throw Error("Choose UT 469 flag maps and up to 16 human players");
      if(input.gameSlug==="swat-4-gold-edition" && (input.build!=="1.1" || teams!==1 || !humans ||
        input.schedule.some((s,i)=>s.goal?.objective!==(i===2?"rescue-civilians":"mission"))))
        throw Error("Choose a SWAT 4 mission or civilian rescue on the original 1.1 build");
      if(input.gameSlug===gesSlug) {
        if(input.build!=="5.0.6" || input.players.length>32 || input.players.some(p=>p.bot) ||
          input.schedule.some(s=>!gesMap.test(s.mapId)) || teams!==2 ||
          input.players.filter(p=>p.team===input.players[0].team).length!==input.players.length/2)
          throw Error("Choose GoldenEye team maps and two balanced teams");
      }
      const reader=descriptor(input);
      const c=planFromTemplate({...input,source:reader.source,template:{key:t.key,version:t.version}},reader);
      await table.insertOne({_id:c.eventId,campaign:c,series:{goals:input.schedule.map(s=>s.goal??(input.gameSlug==="no-more-room-in-hell"?{objective:"extract"}:null))}});
      return c;
    },
    async reserve(id:string,revision:number,b:Reservation){
      const {c}=await load(id);
      const previous=c.chapters[c.next-1]?.evidence?.finishedAt;
      if(revision!==c.revision||b.build!==c.build||b.map!==c.chapters[c.next]?.mapId||
        !Number.isSafeInteger(b.startedAfter) || (previous && b.startedAfter<Date.parse(previous)) ||
        b.startedAfter<Date.parse(c.chapters[c.next].startsAt)||b.startedAfter>Date.now()||
        c.chapters.some(ch=>ch.attempts.includes(b.attempt)||ch.evidence?.matchId===b.match))throw Error("Invalid reservation");
      if(!b.match.trim()||!b.attempt.trim()||b.roster.some(p=>!p.account.trim()||!p.side.trim()))throw Error("Missing match or participant");
      const next=beginChapter(c,b.attempt,descriptor(c));
      if(b.host){
        if(!readHost || !resolveAccount) throw Error("Trusted host and linked accounts required");
        checkHostReservation({...b,endedBy:Date.now(),game:c.gameSlug,edition:c.editionSlug},b.host);
      }
      // Record when the server established the roster. Backfilled reservations
      // and supplied recordings may be evaluated but cannot establish live proof.
      let linkedAt:number|undefined;
      if(resolveAccount && !b.roster.some(p=>p.bot)){
        const accounts=await Promise.all(b.roster.map(p=>resolveAccount(c.gameSlug,p.id)));
        if(accounts.some((account,i)=>account!==b.roster[i].account))throw Error("Unlinked account");
        linkedAt=Date.now();
      }
      seriesReader(next,{...b,endedBy:Date.now()+1},async()=>{throw Error("No result yet");});
      const write=await table.updateOne({_id:id,"campaign.revision":revision},{
        $set:{campaign:next,"series.reservation":b,...(linkedAt ? {"series.linkedAt":linkedAt} : {})},
        ...(!linkedAt ? {$unset:{"series.linkedAt":""}} : {})
      });
      if(!write.matchedCount)throw Error("Campaign changed");
      return next;
    },
    async finish(id:string,attempt:string,collect?:(match:string)=>Promise<Recording>){
      const {c,series}=await load(id);
      if(c.chapters.some(ch=>ch.evidence?.attempt===attempt))return c;
      const b=series.reservation;
      if(!b||b.attempt!==attempt)throw Error("Missing reservation");
      if(b.host){
        if(collect || !readHost || !resolveAccount || !series.linkedAt) throw Error("Reserved host capture required");
        const final=await readHost(b.host,attempt);
        const accounts=await Promise.all(b.roster.map(p=>resolveAccount(c.gameSlug,p.id)));
        if(accounts.some((account,i)=>account!==b.roster[i].account))throw Error("Account changed during match");
        const binding={...b,startedAfter:Math.max(b.startedAfter,series.linkedAt),endedBy:Date.now(),game:c.gameSlug,edition:c.editionSlug};
        const {match,record}=readHostFinal(binding,b.host,final);
        if(c.chapters.some(ch=>ch.evidence?.matchId===match))throw Error("Duplicate host match");
        const reader=seriesReader(c,{...binding,match},async()=>record);
        // Private rehearsals only. No verifiedAttempts or production match credit.
        return repo.finish(id,attempt,reader,false);
      }
      // The League payload independently reports the game build. Other
      // providers require an additional build witness before promotion.
      const verified=!collect && !!series.linkedAt && c.gameSlug==="league-of-legends";
      const read=collect??(async(match:string)=>{
        const result=await fetchSeriesMatch(c.gameSlug,match,b.region);
        if(verified){
          if(!resolveAccount)throw Error("Linked account check required");
          const accounts=await Promise.all(b.roster.map(p=>resolveAccount(c.gameSlug,p.id)));
          if(accounts.some((account,i)=>account!==b.roster[i].account))throw Error("Account changed during match");
        }
        return result;
      });
      const startedAfter=verified ? Math.max(b.startedAfter,series.linkedAt!) : b.startedAfter;
      const reader=seriesReader(c,{...b,startedAfter,goal:series.goals[c.next]??undefined,endedBy:Date.now()},read);
      return repo.finish(id,attempt,reader,verified);
    }
  };
}
