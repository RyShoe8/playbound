import { listEditionsForGames } from "../editions";
import { lastSession, reviewSession } from "./lastSession";
import {routeTemplates} from "../events/campaignRoutes";
import Library from "../models/OwnedStoreLibrary";
import type {PlatformGame} from "./platformAchievements";
import dbConnect from "../db";
import { listGames } from "../catalog";
import TelemetryEvent from "../models/TelemetryEvent";
import { PLAY_START_MATCH } from "../admin/gameplayEvents";
import { fields, playerScope, validEnd } from "./read";
import { sharedLaunches } from "./partyLaunches";
import { buildProfile, type ProfileEvent, type ProfileGame } from "./profile";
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
export async function readGamingProfile(userId:string, offset=0, catalog?:ProfileGame[], own=false) {
  await dbConnect();
  const [current, plays, runs, shared] = await Promise.all([
    catalog ? undefined : listGames(),
    TelemetryEvent.aggregate<ProfileEvent>([
      {$match:{userId, ...playerScope, "properties.gameSlug":{$type:"string"}, $or:[
        PLAY_START_MATCH, validEnd,
        {event:"save_operation","properties.operation":"snapshot","properties.outcome":"captured"},
        {event:"save_operation","properties.operation":"upload","properties.outcome":"uploaded"},
      ]}},
      {$project:{...fields, player:"$$REMOVE", slug:"$properties.gameSlug", event:1}},
    ]),
    campaignTable().then(table=> table.find({"campaign.players.id":userId, "campaign.next":{$gt:0},
      "campaign.source":{$in:["etlegacy-objective-v1","openra-server-replay-v1",...routeTemplates.map(t=>t.key+"-v1")]}},
      {projection:{campaign:1}}).toArray()),
    sharedLaunches(userId),
  ]);
  const games=catalog ?? current ?? [];
  const profile=buildProfile(games,plays,shared,runs.map(r=>r.campaign),userId,offset);
  if (!own) return profile;
  const last = lastSession(games,plays,shared);
  if (!last) return {...profile,lastSession:null};
  const game = current?.find(row => row.slug===last.slug);
  let review = null;
  if (game?.status==="published") {
    try {
      const builds = await listEditionsForGames([game], { includeInactive:false, strictBatch:true });
      review = reviewSession(game, last, builds.get(last.slug) || []);
    } catch {
      // Keep the receipt readable when the current edition lookup fails.
    }
  }
  const {slug,minutes,edition,shared:group}=last;
  return {...profile,lastSession:{slug,minutes,edition,shared:group,review}};
}
