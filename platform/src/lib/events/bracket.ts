import mongoose, { Types } from "mongoose";
import dbConnect from "@/lib/db";
import { Tournament, TournamentMatch, TournamentParticipant, TournamentTeam } from "@/lib/models/Tournament";
import PlatformEvent from "@/lib/models/PlatformEvent";
import { includesValorant, VALORANT_MIN_TEAMS, valorantRequirement, valorantSetupProblem } from "./tournamentRules";
import { seedOrder, validateScore } from "./bracketHelpers";

function reject(message:string, status=409):never {
  throw Object.assign(new Error(message),{status});
}

// Seeding, byes and next-round links must be committed together. A retry
// returns the existing bracket, even after the first match has been played.
export async function generateSingleElimBracket(tournamentId:string) {
  await dbConnect();
  return mongoose.connection.transaction(async session=>{
    const t=await Tournament.findById(tournamentId).session(session);
    if(!t)reject("Tournament not found",404);
    if(t.format!=="single_elim")reject("Select single elimination to generate a bracket.",400);
    const existing=await TournamentMatch.countDocuments({tournamentId}).session(session);
    if(existing || t.bracketGeneratedAt)return {matches:existing};
    const event = await PlatformEvent.findById(t.eventId)
      .select("gameSlug additionalGames").session(session).lean();
    if (!event) reject("Event not found", 404);
    const valorant = includesValorant(event);
    if (valorant) {
      const problem = valorantSetupProblem(t.teamSize);
      if (problem) reject(problem, 400);
    }
    const registered=await TournamentParticipant.find({tournamentId,userId:{$ne:null},
      state:{$in:t.checkInRequired?["checked_in"]:["registered","checked_in"]}})
      .sort({createdAt:1,_id:1}).session(session);
    let players=registered;
    if(t.teamSize>1){
      const present=new Map(registered.map(p=>[String(p.userId),String(p.teamId)]));
      const teams=await TournamentTeam.find({tournamentId}).sort({createdAt:1,_id:1}).session(session);
      players=[];
      for(const team of teams){
        const ids:string[]=team.memberUserIds.map(String);
        if(ids.length!==t.teamSize || new Set(ids).size!==ids.length || !ids.every(id=>present.get(id)===String(team._id)))continue;
        const slot=await TournamentParticipant.findOneAndUpdate({tournamentId,teamId:team._id,userId:null},
          {$setOnInsert:{state:"registered"}},{upsert:true,returnDocument:"after",session});
        players.push(slot);
      }
    }
    // Count eligible rosters only. The transaction rolls back team slots on rejection.
    if (valorant && players.length < VALORANT_MIN_TEAMS) {
      const stage = t.checkInRequired ? "fully checked in" : "fully registered";
      reject(`${valorantRequirement} Teams ${stage}: ${players.length}.`, 400);
    }
    if(players.length<2)reject(t.checkInRequired?"At least two full entries must check in.":"Register at least two full entries.",400);
    if(players.length>4096)reject("Bracket size exceeds the supported limit.",400);
    players.sort((a,b)=>(a.seed??Infinity)-(b.seed??Infinity) ||
      Number(b.state==="checked_in")-Number(a.state==="checked_in"));
    await TournamentParticipant.bulkWrite(players.map((p,i)=>({updateOne:{
      filter:{_id:p._id,tournamentId},update:{$set:{seed:i+1,state:"active"}}
    }})),{session});

    const slots=seedOrder(players.length).map(n=>n===null?null:players[n-1]._id);
    const rounds:Types.ObjectId[][]=[];
    for(let count=slots.length/2;count>=1;count/=2)rounds.push(Array.from({length:count},()=>new Types.ObjectId()));
    const rows=rounds.flatMap((ids,r)=>ids.map((_id,i)=>{
      const a=r===0?slots[2*i]:r===1&&!slots[4*i+1]?slots[4*i]:null;
      const b=r===0?slots[2*i+1]:r===1&&!slots[4*i+3]?slots[4*i+2]:null;
      const bye=r===0 && !b;
      return {_id,tournamentId,round:r+1,matchNumber:i+1,participantAId:a,participantBId:b,
        winnerParticipantId:bye?a:null,status:bye?"completed":"pending",
        nextMatchId:rounds[r+1]?.[Math.floor(i/2)]??null,nextMatchSlot:rounds[r+1]?(i%2?"B":"A"):null};
    }));
    t.bracketGeneratedAt=new Date();
    await t.save({session});
    await TournamentMatch.insertMany(rows,{session});
    return {matches:rows.length};
  });
}

type Request={
  tournamentId:string; matchId:string; actor:string; referee:boolean;
  action:"complete_match"|"dispute"|"resolve"|"substitute";
  reason?:string; winnerParticipantId?:string; scoreA?:number|null; scoreB?:number|null;
  previousId?:string; replacementId?:string;
};

export async function updateMatch(opts:Request){
  await dbConnect();
  const {tournamentId,actor,action}=opts;
  return mongoose.connection.transaction(async session=>{
    const t=await Tournament.findById(tournamentId).session(session);
    if(!t)reject("Tournament not found",404);
    // Serialize reports and corrections across adjacent rounds.
    await Tournament.updateOne({_id:t._id},{$inc:{__v:1}},{session});
    const m=await TournamentMatch.findOne({_id:opts.matchId,tournamentId}).session(session);
    if(!m || m.status==="cancelled")reject("Match not found",404);
    const a=String(m.participantAId||""),b=String(m.participantBId||"");
    if(!a || !b)reject("Wait for both participants.");
    const reason=opts.reason?.trim();
    if(action!=="complete_match" && !reason)reject("Give a reason for this change.",400);
    const log={actor,reason,kind:action,at:new Date()};
    if(!opts.referee && action!=="dispute")reject("Organizer access required.",403);
    const next=m.nextMatchId?await TournamentMatch.findOne({_id:m.nextMatchId,tournamentId}).session(session):null;
    if(m.nextMatchId&&!next)reject("Missing next round.");
    if(action==="dispute"){
      if(m.status!=="completed")reject("There is no result to dispute.");
      const teams=await TournamentTeam.find({tournamentId,memberUserIds:actor}).distinct("_id").session(session);
      if(!await TournamentParticipant.exists({tournamentId,_id:{$in:[a,b]},$or:[{userId:actor},{teamId:{$in:teams}}]}).session(session))
        reject("Only players in this match can dispute a result.",403);
      if(m.disputed)return;
      if((m.history||[]).length>=64)reject("Contact support to review this match.");
      m.disputed=true;
      m.history.push(log);
    }else if(action==="substitute"){
      const {previousId,replacementId}=opts;
      if(t.teamSize!==1 || m.round!==1 || !["pending","scheduled"].includes(m.status) ||
        !previousId || ![a,b].includes(previousId) || !replacementId || [a,b].includes(replacementId))
        reject("Substitutions require an unplayed first round and an unused reserve.");
      const seat=await TournamentParticipant.findOne({_id:previousId,tournamentId}).session(session);
      const reserve=await TournamentParticipant.findOne({_id:replacementId,tournamentId,userId:{$ne:null},
        state:{$in:["registered","checked_in"]},seed:null}).session(session);
      if(!seat || !reserve || (t.checkInRequired&&!reserve.checkedInAt))reject("Check in the reserve first.");
      reserve.seed=seat.seed; reserve.state="active";
      seat.seed=null; seat.state="eliminated";
      await seat.save({session});await reserve.save({session});
      m[previousId===a?"participantAId":"participantBId"]=reserve._id;
      m.history.push({...log,previousId,replacementId});
    }else{
      const winner=opts.winnerParticipantId||"",sa=opts.scoreA??null,sb=opts.scoreB??null;
      const invalid=validateScore(a,b,winner,sa,sb);
      if(invalid)reject(invalid,400);
      const old=String(m.winnerParticipantId||"");
      if(action==="complete_match" && m.status==="completed"){
        if(old===winner && m.scoreA===sa && m.scoreB===sb)return;
        reject("A result is already recorded. Use the correction form.");
      }
      if(action==="resolve" && m.status!=="completed")reject("No recorded result.");
      if(action==="resolve" && !m.disputed && old===winner && m.scoreA===sa && m.scoreB===sb)return;
      if(await TournamentMatch.exists({tournamentId,nextMatchId:m._id,disputed:true}).session(session))
        reject("Resolve the disputed previous round first.");
      if(next){
        const slot=m.nextMatchSlot==="B"?"participantBId":"participantAId";
        if(next[slot] && String(next[slot])!==(old||winner))reject("Next round has a different participant.");
        if(old!==winner){
          if(!["pending","scheduled"].includes(next.status))reject("The next round already started. Its participants are locked.");
          next[slot]=winner;
          await next.save({session});
        }
      }
      if(old!==winner){
        for(const id of [a,b]){
          const state=id===winner?(next?"active":"winner"):"eliminated";
          const p=await TournamentParticipant.updateOne({_id:id,tournamentId},{$set:{state}},{session});
          if(!p.matchedCount)reject("The roster changed.");
        }
      }
      m.history.push({...log,winner,scoreA:sa,scoreB:sb});
      m.status="completed";m.disputed=false;m.winnerParticipantId=winner;m.scoreA=sa;m.scoreB=sb;
    }
    await m.save({session});
  });
}
