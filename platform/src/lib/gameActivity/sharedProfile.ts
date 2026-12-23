import mongoose from "mongoose";
import Library from "../models/OwnedStoreLibrary";
import { canShareProfile } from "./profile";
import { profileSettings, readGamingProfile } from "./readProfile";
import type { PlatformSummary } from "./platformAchievements";
import type { SteamSummary } from "./steamProfile";

type Connection = {
  _id: mongoose.Types.ObjectId;
  steam?: SteamSummary;
  steamId?: string;
  revision?: number;
  syncIssue?: boolean;
  libraryOff?: boolean;
  achievements?: boolean;
  progressSummary?: PlatformSummary;
};
type Progress = { title: string; earned: number; total: number };
type RetroGame = { Title: string; ConsoleName: string; NumAwarded: number; MaxPossible: number };

// A profile visit must never trigger store syncs or expose connection details.
// Only count cached awards for the currently selected account and revision.
async function steamProgress(userId: string, row: Connection, top: SteamSummary["top"]) {
  const titles = new Map(top.filter(game => game.id).map(game => [String(game.id), game.title]));
  if (!row.achievements || !titles.size) return [];
  const connectionId = String(row._id);
  const revision = row.revision ?? 0;
  const ids = Array.from(titles.keys(), id => connectionId + ":" + revision + ":" + id);
  const cache = mongoose.connection.collection<{_id: string}>("storeawardcache");
  const counts = await cache.aggregate<{appId:string; earned:number; total:number}>([
    {$match:{_id:{$in:ids},userId,connectionId,revision}},
    {$project:{_id:0,appId:1,total:{$size:"$awards"},
      earned:{$size:{$filter:{input:"$awards",as:"award",cond:{$eq:["$$award.earned",true]}}}}}},
  ]).toArray();
  return counts.map(({appId,earned,total})=>({title:titles.get(appId), earned, total}));
}

async function sharedImports(userId: string) {
  const table = await profileSettings();
  const [settings, rows, retro] = await Promise.all([
    table.findOne({_id:userId},{projection:{platformSummary:1,steam:1,steamLibraryHidden:1,steamSyncIssue:1}}),
    Library.find({userId,$or:[{steamId:{$exists:true}},{achievements:true}]})
      .select("steam steamId revision libraryOff syncIssue achievements progressSummary")
      .sort({selectedAt:-1,_id:1}).lean<Connection[]>(),
    mongoose.connection.collection<{_id:string; games:RetroGame[]}>("retroachievementprofiles")
      .findOne({_id:userId},{projection:{games:1}}),
  ]);
  const selected = rows.find(row=>row.steamId);
  const summary = selected
    ? (!selected.libraryOff && !selected.syncIssue ? selected.steam : null)
    : (!settings?.steamLibraryHidden && !settings?.steamSyncIssue ? settings?.steam : null);
  const steam = summary ? {
    games:summary.games, minutes:summary.minutes, played:summary.played, recent:summary.recent,
    top:summary.top.slice(0,50).map(({id,title,minutes})=>({id,title,minutes})),
  } : null;

  // Prefer a synced result over an older file import of the same game.
  const byStore = new Map<string,Map<string,Progress>>();
  function record(store:string, title:string | undefined, earned:number, total:number) {
    if (!store || !title || !Number.isSafeInteger(earned) || !Number.isSafeInteger(total) ||
        earned <= 0 || earned > total) return;
    const games = byStore.get(store) ?? new Map<string,Progress>();
    if (!games.has(title)) games.set(title,{title,earned,total});
    byStore.set(store,games);
  }
  if (steam && selected) {
    for (const g of await steamProgress(userId,selected,steam.top)) record("Steam",g.title,g.earned,g.total);
  }
  for (const game of retro?.games ?? []) {
    record("RetroAchievements",game.Title+" ("+game.ConsoleName+")",game.NumAwarded,game.MaxPossible);
  }
  const synced = rows.filter(row=>row.achievements && row.progressSummary).map(row=>row.progressSummary);
  for (const source of [...synced,settings?.platformSummary]) {
    for (const g of source?.games ?? []) record(g.store,g.title,g.earned,g.total);
  }
  const achievements = Array.from(byStore,([store,entries])=>{
    const games = [...entries.values()].sort((a,b)=>b.earned-a.earned || a.title.localeCompare(b.title));
    return {store,earned:games.reduce((n,g)=>n+g.earned,0),count:games.length,top:games.slice(0,10)};
  }).sort((a,b)=>b.earned-a.earned).slice(0,20);
  return {steam,achievements};
}

export async function readSharedProfile(userId:string, relationship:string,
  preferences?:Parameters<typeof canShareProfile>[2]) {
  if (!canShareProfile("public",relationship,preferences)) return null;
  const table = await profileSettings();
  const access = await table.findOne({_id:userId},{projection:{sharing:1}});
  if (!canShareProfile(access?.sharing,relationship,preferences)) return null;
  const [stats,imports] = await Promise.all([readGamingProfile(userId),sharedImports(userId)]);
  return {stats,...imports};
}
export type SharedGamingProfile = NonNullable<Awaited<ReturnType<typeof readSharedProfile>>>;
