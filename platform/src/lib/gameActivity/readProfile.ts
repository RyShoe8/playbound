import Library from "../models/OwnedStoreLibrary";
import type {PlatformGame} from "./platformAchievements";
import dbConnect from "../db";
import { listGames } from "../catalog";
import TelemetryEvent from "../models/TelemetryEvent";
import { PLAY_START_MATCH } from "../admin/gameplayEvents";
import { fields, playerScope, validEnd } from "./read";
import { buildProfile, type ProfileEvent, type ProfileGame, type PartyPair } from "./profile";
import { campaignTable } from "../events/campaignStore";
import { profileSettings } from "../library/ownedSources";
export { profileSettings };

// Only match exact names, and skip ambiguous editions within a store.
export async function platformGamesForTitle(userId:string, title:string) {
  const table = await profileSettings();
  const result = await table.findOne({_id:userId}, {projection:{
    platformGames: {$filter:{input:"$platformGames",as:"game",cond:{$eq:["$$game.title",{$literal:title}]}}},
  }});
  const linked=await Library.find({userId,achievements:true,"progress.title":title},
    {progress:{$elemMatch:{title}}}).lean<{progress:PlatformGame[]}[]>();
  const current=linked.flatMap(r=>r.progress??[]);
  const games = [...current,...(result?.platformGames??[]).filter(g=>!current.some(p=>p.id===g.id))];
  const seen = new Set<string>(), duplicates = new Set<string>();
  for (const {store} of games) {
    if (seen.has(store)) duplicates.add(store);
    seen.add(store);
  }
  return games.filter(game => !duplicates.has(game.store));
}

// A single indexed user history and a batched check for co-players replace
// one activity, percentile, and ownership request per game.
export async function readGamingProfile(userId:string, offset=0, catalog?:ProfileGame[]) {
  await dbConnect();
  const [games, plays, runs] = await Promise.all([
    catalog ?? listGames(),
    TelemetryEvent.aggregate<ProfileEvent>([
      {$match:{userId, ...playerScope, "properties.gameSlug":{$type:"string"}, $or:[
        PLAY_START_MATCH, validEnd,
        {event:"save_operation","properties.operation":"snapshot","properties.outcome":"captured"},
        {event:"save_operation","properties.operation":"upload","properties.outcome":"uploaded"},
      ]}},
      {$project:{...fields, player:"$$REMOVE", slug:"$properties.gameSlug", event:1}},
    ]),
    campaignTable().then(table=> table.find({"campaign.players.id":userId, "campaign.next":{$gt:0},
      "campaign.source":{$in:["etlegacy-objective-v1","openra-server-replay-v1"]}},
      {projection:{campaign:1}}).toArray()),
  ]);
  const ids = [...new Set(plays.map(p=>p.party).filter((s):s is string=>typeof s==="string" && !!s))];
  const shared = ids.length ? await TelemetryEvent.aggregate<PartyPair>([
    {$match:{...playerScope,event:"edition_launched",userId:{$type:"string",$ne:userId},
      "properties.gameSlug":{$in:[...new Set(plays.filter(p=>p.party).map(p=>p.slug))]},
      "properties.partyId":{$in:ids}}},
    {$group:{_id:{slug:"$properties.gameSlug",party:"$properties.partyId"}}},
    {$replaceWith:"$_id"},
  ]) : [];
  return buildProfile(games,plays,shared,runs.map(r=>r.campaign),userId,offset);
}
