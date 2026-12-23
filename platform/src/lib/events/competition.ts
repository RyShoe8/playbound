import { includesValorant, valorantRequirement } from "@/lib/events/tournamentRules";
import {TournamentTeam} from "@/lib/models/Tournament";
import User from "@/lib/models/User";
import {canOpenScheduled} from "./scheduled";

import type { TournamentDoc,TournamentMatchDoc,TournamentParticipantDoc } from "@/lib/models/Tournament";
import type { PlatformEventDoc } from "@/lib/models/PlatformEvent";

type EventInfo=Pick<PlatformEventDoc,"gameSlug"|"additionalGames"|"eventType"|"status"|"startsAt"|"endsAt"|"organizerId"|"createdBy">;
type Competition=Pick<TournamentDoc,"_id"|"teamSize"|"format"|"checkInRequired">;
type Participant=Pick<TournamentParticipantDoc,"_id"|"userId"|"teamId"|"state"|"seed">;
type Match=Pick<TournamentMatchDoc,"_id"|"round"|"matchNumber"|"status"|"disputed"|"nextMatchId"|"participantAId"|"participantBId"|"winnerParticipantId"|"scoreA"|"scoreB"> & {
  history?:ReadonlyArray<Pick<TournamentMatchDoc["history"][number],"kind"|"reason"|"at"|"winner"|"scoreA"|"scoreB">>;
};
// One viewer-specific projection for the web, phone and Electron. Never put
// dispute notes, account ids or organizer controls on the public scoreboard.
export async function competitionView(event:EventInfo, tournament:Competition, participants:Participant[], matches:Match[], viewer?:string, admin=false){
  const [teams,users]=await Promise.all([
    TournamentTeam.find({tournamentId:tournament._id}).select("name memberUserIds").lean(),
    User.find({_id:{$in:participants.map(p=>p.userId).filter(Boolean)}}).select("username").lean(),
  ]);
  const names=new Map(users.map(u=>[String(u._id),u.username]));
  const referee=!!viewer&&(admin || viewer===String(event.organizerId||event.createdBy));
  const members=participants.map(p=>{
    const team=!p.userId && teams.find(t=>String(t._id)===String(p.teamId));
    const mine=!!viewer && (p.userId ? viewer===String(p.userId) : Boolean(team && team.memberUserIds.map(String).includes(viewer)));
    return {id:String(p._id),mine,individual:!!p.userId,label:(team && team.name)||names.get(String(p.userId))||"Player",seed:p.seed,state:p.state};
  });
  const active=new Set(members.filter(p=>p.mine).map(p=>p.id));
  const locked=new Set(matches.filter(m=>m.disputed).map(m=>String(m.nextMatchId)));
  const windowOpen=canOpenScheduled(event,true);
  return {referee,teamSize:tournament.teamSize,checkInRequired:tournament.checkInRequired,
    requirement:includesValorant(event) ? valorantRequirement : undefined,
    format:tournament.format,entrants:members,rounds:matches.map(m=>{
      const id=String(m._id),a=String(m.participantAId||""),b=String(m.participantBId||"");
      const mine=active.has(a)||active.has(b);
      return {id,a,b,round:m.round,number:m.matchNumber,winner:String(m.winnerParticipantId||""),
        scoreA:m.scoreA,scoreB:m.scoreB,disputed:Boolean(m.disputed),locked:locked.has(id),mine,
        join:!!(mine&&a&&b&&windowOpen&&!locked.has(id)&&["pending","scheduled","live"].includes(m.status)),
        log:referee?(m.history||[]).map(h=>({action:h.kind,reason:h.reason,at:h.at?.toISOString(),
          winner:String(h.winner||""),a:h.scoreA,b:h.scoreB})):[]};
    })};
}
