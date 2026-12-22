import { Tournament, TournamentMatch, TournamentParticipant, TournamentTeam } from "@/lib/models/Tournament";
import PlatformEvent from "@/lib/models/PlatformEvent";
import {canOpenScheduled} from "./scheduled";

export async function matchPlayers(eventId:string,matchId:string):Promise<string[]>{
  const event=await PlatformEvent.findById(eventId).lean();
  if(!event||event.eventType!=="tournament"||!canOpenScheduled(event,true))return [];
  const tournament=await Tournament.findOne({eventId}).lean();
  if(!tournament)return [];
  const tournamentId=tournament._id;
  const match=await TournamentMatch.findOne({_id:matchId,tournamentId,status:{$in:["pending","scheduled","live"]}}).lean();
  if(!match?.participantAId||!match.participantBId||
      await TournamentMatch.exists({tournamentId,nextMatchId:matchId,disputed:true}))return [];
  const participants=await TournamentParticipant.find({tournamentId,state:"active",_id:{$in:[match.participantAId,match.participantBId]}}).lean();
  if(participants.length!==2)return [];
  const teams=await TournamentTeam.find({tournamentId,_id:{$in:participants.map(p=>p.teamId).filter(Boolean)}}).lean();
  const users=participants.flatMap(p=>p.userId?[String(p.userId)]:
    (teams.find(t=>String(t._id)===String(p.teamId))?.memberUserIds||[]).map(String));
  return new Set(users).size===2*tournament.teamSize?users:[];
}
