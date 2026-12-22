import Party from "@/lib/models/Party";
import Presence from "@/lib/models/Presence";
import { STALE_AFTER_MS } from "@/lib/presence/types";

type IdleCandidate = {
  _id:unknown; leaderId:unknown; lastActivity:Date; status:string;
  members?:{userId:unknown}[];
};

// The host also has to be on this roster. A heartbeat from another party
// cannot keep an abandoned room open. Legacy clients may omit currentPartyId.
export async function renewLiveRooms(candidates:IdleCandidate[], now:Date) {
  const kept=new Set<string>();
  if(!candidates.length)return kept;
  const hosts=await Presence.find({
    userId:{$in:[...new Set(candidates.map(c=>String(c.leaderId)))]},
    status:{$ne:"offline"},lastHeartbeat:{$gte:new Date(now.getTime()-STALE_AFTER_MS)}
  }).select("userId currentPartyId").lean();
  const active=new Map(hosts.map(h=>[String(h.userId),h.currentPartyId]));
  for(const room of candidates){
    const host=String(room.leaderId),id=String(room._id);
    const claimed=active.get(host);
    if(!active.has(host) || (claimed && String(claimed)!==id) ||
       !room.members?.some(member=>String(member.userId)===host))continue;
    // A concurrent member action, host transfer, or close takes precedence.
    kept.add(id);
    await Party.updateOne(idleSnapshot(room),{$max:{lastActivity:now}},{timestamps:false});
  }
  return kept;
}

export function idleSnapshot(room:IdleCandidate) {
  return {_id:room._id,leaderId:room.leaderId,lastActivity:room.lastActivity,status:room.status};
}
