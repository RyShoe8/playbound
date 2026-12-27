import { connection, Types, type mongo } from "mongoose";
import type { CampaignDocument } from "@/lib/events/campaignRepository";
import { deletionBlocker } from "./deletion";
import { eraseFiles, removeWorldMembership } from "./files";

const gone = "Deleted player";

// The campaign belongs to the whole party. Replace the seat, including the
// result history and keyed preferences, without discarding other players' stats.
async function removeCampaignPlayer(id:string) {
  const db = connection.db!;
  const campaigns = db.collection<CampaignDocument>("event_campaigns");
  for await (const doc of campaigns.find({$or:[{"campaign.players.id":id},{"campaign.organizerId":id},{"campaign.chapters.edit.userId":id}]})) {
    const {campaign:c,runner} = doc;
    if (runner?.mission) throw Error("Campaign session still active");
    const seat = "former-"+new Types.ObjectId().toString();
    const player = c.players.find(p=>p.id===id);
    const name = player?.name;
    if (player) { player.id=seat; player.name=gone; }
    if (c.organizerId===id) c.organizerId=seat;
    for (const chapter of c.chapters) {
      if (chapter.edit?.userId===id) { delete chapter.edit; delete chapter.recap; }
      else if (name && chapter.recap) chapter.recap=chapter.recap.replaceAll(name,gone);
      for (const row of chapter.evidence?.players || []) if (row.id===id) row.id=seat;
    }
    if (runner) {
      for (const map of [runner.ready,runner.profiles,runner.factoryNames,runner.highlights]) if(map) delete map[id];
      if (name && runner.message) runner.message=runner.message.replaceAll(name,gone);
    }
    // Reuse the recording worker's withdrawal path. Keep its cleanup keys
    // until storage confirms removal, even after the member record goes away.
    if (player) {
      const {playerRecap} = await import("@/lib/events/recapJobs.server");
      for (const key of Object.keys(doc.videoRequests || {})) await playerRecap(doc._id,id,Number(key),"remove");
      await db.collection("campaign_video_jobs").updateMany({event:doc._id},
        {$set:{status:"withdrawn",nextClean:Date.now()+600000,cleaned:false}});
    }
    const filter = {_id:doc._id,"campaign.revision":c.revision,...(runner?{"runner.seq":runner.seq}:{runner:{$exists:false}})};
    c.revision++;
    if(runner) runner.seq++;
    const write=await campaigns.updateOne(filter,{$set:{campaign:c,...(runner?{runner}:{})},...(player?{$unset:{videoRequests:1}}:{})});
    if (!write.matchedCount) throw Error("Campaign changed");
  }
}

// An explicit allowlist. Never infer ownership from a matching display name,
// delete every document that mentions the user, or cascade into the catalog.
const privateRecords = [
  "activepartymemberships","devices","discordconnections","eventrsvps","gamelinks",
  "hyperdisclobbymembers","hyperdiscratings","hyperdiscqueuetickets","importeddevicelibraries",
  "launchercredentials","libraryentries","librarymodentries","mixtapeprofiles","mixtapeuploads",
  "networkpreferences","notifications","ownedstorelibraries","storeawardcache","storeinstalljobs","storeinstalldevices","partymessages",
  "platformsessions","playavailabilities","presences","remoteplaysessions","reviews","telemetryevents",
  "userhardwareprofiles","discussionposts","discussionreactions","guideposts","developerclaims",
  "dedicatedcapacityholds","dedicatedcapacityreservations","multipassactivities","multipassownerships",
  "dedicatedsubscriptions",
];

async function removeRecords(user:Types.ObjectId, email:string) {
  const id = String(user);
  const db = connection.db!;
  const match = {$in:[user,id]};
  // Native operations handle legacy String ids and ObjectIds without casting.
  const table = (name:string)=>db.collection<mongo.Document>(name);
  for(const name of privateRecords) await table(name).deleteMany({userId:match});
  for(const name of ["libraryshelves","gamingprofiles","retroachievementprofiles","campaign_riot_links","multipasssubscriptions","cloudsaveaccounts","gamecircleprefs"]) {
    await db.collection<{_id:string}>(name).deleteOne({_id:id});
  }
  await db.collection<{_id:string}>("gamecheckins").deleteMany({_id:{$in:[id,"preview:"+id,"admin:"+id]}});
  await table("friends").deleteMany({$or:[{requesterId:match},{recipientId:match}]});
  await table("playinvites").deleteMany({$or:[{senderId:match},{recipientId:match}]});
  await table("newslettersubscribers").deleteMany({$or:[{userId:match},{email}]});
  for(const name of ["friendinvites","hostingadmininvites"]) {
    await table(name).deleteMany({$or:[{inviterId:match},{acceptedBy:match},{email}]});
  }
  await table("orbitguestrequests").deleteMany({$or:[{owner:id},{user:id}]});
  for(const name of ["selfhostedaccounts","selfhostedjobs"]) await table(name).deleteMany({owner:id});
  await table("mixtapematches").deleteMany({$or:[{host:id},{client:id}]});
  await table("hyperdiscqueuetickets").deleteMany({matchedWith:id});
  await table("contentreports").deleteMany({reporterId:match});
  for(const name of ["bugreports","gamesubmissions"]) {
    await table(name).deleteMany({$or:[{submittedBy:match},{submittedBy:null,contactEmail:email}]});
  }
  await table("dedicatedsupporttickets").deleteMany({ownerId:match});
  // Embedded arrays intentionally use the native driver, not a partial model schema.
  async function pull(name:string, path:string, member?:string) {
    const field=member?path+"."+member:path;
    const criterion=member?{[member]:match}:match;
    await table(name).updateMany({[field]:match},{$pull:{[path]:criterion}} as mongo.UpdateFilter<mongo.Document>);
  }
  await pull("dedicatedsupporttickets","messages","authorId");
  await pull("dedicatedsubscriptions","admins","userId");
  await pull("communityservers","access","userId");
  await pull("parties","members","userId");
  await pull("parties","historicalMembers","userId");
  await table("parties").updateMany({leaderId:match},{$set:{leaderId:new Types.ObjectId(),name:gone},$unset:{"hosted.leaderUsername":1}});
  await table("parties").updateMany({"boost.userId":match},{$unset:{boost:1}});
  await table("parties").updateMany({"availabilityMatch.userIds":id},{$unset:{availabilityMatch:1}});
  await table("tournamentparticipants").updateMany({userId:match},{$set:{userId:null}});
  await pull("tournamentteams","memberUserIds");
  await table("tournamentteams").updateMany({captainUserId:match},[{$set:{captainUserId:{$arrayElemAt:["$memberUserIds",0]}}}]);
  for(const name of ["cataloggames","catalogmods","editions","developers"]) {
    await table(name).updateMany({ownerUserId:match},{$unset:{ownerUserId:1}});
  }
  const events=table("platformevents");
  await events.updateMany({organizerId:match},{$set:{organizerId:null}});
  await events.updateMany({createdBy:match},{$set:{createdBy:null}});
  await events.updateMany({coverImage:{$regex:"/events/cover-"+id+"-"}},{$set:{coverImage:null}});
  await table("discussionreplies").deleteMany({authorId:match});
  await table("discussionreplies").updateMany({replyToUserId:match},{$unset:{replyToUserId:1,replyToUsername:1}});
  const topics=table("discussiontopics");
  await topics.updateMany({lastReplyUserId:match},{$unset:{lastReplyUserId:1,lastReplyUsername:1}});
  for await (const topic of topics.find({authorId:match},{projection:{_id:1}})) {
    // Preserve other members' replies, including their original topic id.
    await topics.updateOne({_id:topic._id,authorId:match},{$set:{authorId:new Types.ObjectId(),authorUsername:gone,
      title:"Deleted topic",slug:"deleted-"+topic._id,body:"[deleted]",status:"removed"},$unset:{editHistory:1}});
  }
}

export async function processDeletion(now = new Date()) {
  const users = connection.db!.collection("users");
  const account = await users.findOneAndUpdate(
    {disabled:true,deletionRequestedAt:{$type:"date"},deletionDueAt:{$lte:now}},
    {$set:{deletionDueAt:new Date(now.getTime()+10*60_000)}},
    {sort:{deletionDueAt:1},returnDocument:"after",projection:{email:1,deletionDueAt:1}},
  );
  if (!account) return false;
  const id = String(account._id);
  if (!account.email || await deletionBlocker(id)) throw Error("Account requires attention");
  await removeCampaignPlayer(id);
  await removeWorldMembership(account._id);
  await eraseFiles(id);
  await removeRecords(account._id,account.email);
  // The last write removes the job. Any earlier failure leaves it available
  // for the next scheduled run, including after a function timeout.
  const removed = await users.deleteOne({_id:account._id,disabled:true,deletionDueAt:account.deletionDueAt});
  if (!removed.deletedCount) throw Error("Account changed");
  return true;
}
