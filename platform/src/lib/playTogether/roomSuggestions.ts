import { listGames } from "@/lib/catalog";
import { publicAvailability } from "@/lib/friends/publicAvailability";
import { directoryGame, readDirectory } from "@/lib/multiplayer/directorySource";
import PlayAvailability from "@/lib/models/PlayAvailability";
import Presence from "@/lib/models/Presence";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import Notification from "@/lib/models/Notification";
import { STALE_AFTER_MS } from "@/lib/presence/types";
import { canEnterGame } from "@/lib/multiPass/access";
import type { LtpMatchResult } from "./ltpMatch";

// Runs inside the existing matcher lease. A suggestion points to a new directory
// read. Nothing here creates a party, exposes another user's intent or claims a seat.
export async function suggestRooms(now:number):Promise<LtpMatchResult> {
  const [available,watches] = await Promise.all([
    publicAvailability(undefined,now,true),
    PlayAvailability.find({"roomWatches.0":{$exists:true}}).select("userId roomWatches").lean(),
  ]);
  const result = {activeLookingUsers:available.size,partiesJoined:0,partiesCreated:0,notificationsSent:0};
  const interests = new Map<string,Set<string>>();
  for (const [userId,{preferences}] of available) {
    if (preferences.mode==="games") interests.set(userId,new Set(preferences.games));
  }
  for (const watch of watches) {
    const id = String(watch.userId);
    interests.set(id,new Set([...(interests.get(id) || []), ...watch.roomWatches]));
  }
  const ids = [...interests.keys()];
  if (!ids.length) return result;
  const wanted = new Set([...interests.values()].flatMap(set=>[...set]));
  const games = (await listGames()).filter(g=>wanted.has(g.slug) && directoryGame(g));
  if (!games.length) return result;
  const [directory,users,grouped,playing] = await Promise.all([
    readDirectory(games,undefined,Number.MAX_SAFE_INTEGER),
    User.find({_id:{$in:ids},disabled:{$ne:true},"preferences.appearOffline":{$ne:true},
      "preferences.hideActivityFromFriends":{$ne:true},"preferences.notifyFriendActivity":{$ne:false},
      "preferences.allowPlayInvites":{$ne:false}}).select("_id").lean(),
    Party.distinct("members.userId",{"members.userId":{$in:ids},status:{$ne:"ended"}}),
    Presence.distinct("userId",{userId:{$in:ids},status:{$in:["launching","playing"]},lastHeartbeat:{$gt:new Date(now-STALE_AFTER_MS)}}),
  ]);
  const busy = new Set([...grouped,...playing].map(String));
  const candidates = directory?.items.filter(r=>r.capacity && r.occupied && r.occupied>(r.bots || 0)) || [];
  if (!candidates.length) return result;
  const day = new Date(now).toISOString().slice(0,10);
  const key = "room-suggestion:"+day;
  const sent = await Notification.distinct("userId",{userId:{$in:ids},dedupeKey:key});
  for (const id of sent) busy.add(String(id));
  for (const user of users) {
    if (Date.now()-now>35000) break;
    const userId=String(user._id);
    if (busy.has(userId)) continue;
    const room = candidates.find(r=>interests.get(userId)?.has(r.game));
    if (!room || Date.parse(room.expiresAt)<=Date.now() || !await canEnterGame(room.game,userId)) continue;
    // Re-read consent at delivery, including stops made during a sweep.
    if (!await PlayAvailability.exists({userId,roomWatches:room.game})) {
      const prefs=(await publicAvailability(userId,Date.now(),true)).get(userId)?.preferences;
      if (prefs?.mode!=="games" || !prefs.games.includes(room.game)) continue;
    }
    const query = new URLSearchParams({section:"servers",game:room.game});
    if (room.edition) query.set("edition",room.edition);
    const write=await Notification.updateOne({userId,dedupeKey:key},{$setOnInsert:{
      type:"room_suggestion",title:room.gameTitle.slice(0,200),
      body:"A public room recently reported players and open space. Check current listings before joining.",
      href:"/multiplayer?"+query,meta:{gameSlug:room.game,expiresAt:room.expiresAt},
    }},{upsert:true});
    result.notificationsSent+=write.upsertedCount;
  }
  return result;
}
