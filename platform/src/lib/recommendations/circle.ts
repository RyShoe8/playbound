import { myPlaytime } from "./myPlaytime";
import dbConnect from "@/lib/db";
import mongoose, {Types} from "mongoose";
import { avatarUrl } from "@/lib/avatarUrl";
import User from "@/lib/models/User";
import Friend from "@/lib/models/Friend";
import LibraryEntry from "@/lib/models/LibraryEntry";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { profileSettings } from "@/lib/library/ownedSources";
import { canShareProfile } from "@/lib/gameActivity/profile";
import { playerScope, validEnd } from "@/lib/gameActivity/partyLaunches";
import { listFriendsForUser } from "@/lib/friends/friendsList";
import { publicAvailability } from "@/lib/friends/publicAvailability";
import { currentEditionSlug } from "@/lib/editionRedirects";
import { listDiscoverableGames as listGames } from "@/lib/access/discover";
import { isAlternateEdition } from "@/lib/editionTypes";
import { listEditionsForGames } from "@/lib/editions";
import { similarGamesFor } from "./similarGames.server";
import { nearby, commonGenres, type Point, type PickCard } from "./selection";

type Prefs={_id:string;area?:Point;hidden?:string[]};
export const preferences=()=>mongoose.connection.db!.collection<Prefs>("gamecircleprefs");

async function recruits(id:string,area:Point,genres:string[], games:Awaited<ReturnType<typeof listGames>>) {
  const [available,links]=await Promise.all([publicAvailability(),Friend.find({$or:[{requesterId:id},{recipientId:id}]}).select("requesterId recipientId").lean()]);
  const skip=new Set([id,...links.flatMap(l=>[String(l.requesterId),String(l.recipientId)])]);
  const candidates=await preferences().find({_id:{$in:[...available.keys()].filter(k=>!skip.has(k)&&Types.ObjectId.isValid(k))},area:{$exists:true}}).toArray();
  const eligible=candidates.filter(c=>c.area && nearby(area,c.area)).map(c=>c._id);
  if(!eligible.length)return [];
  const people=await User.find({_id:{$in:eligible},disabled:{$ne:true},needsUsername:{$ne:true},
    "preferences.findableByGames":true,"preferences.appearOffline":{$ne:true},"preferences.hideActivityFromFriends":{$ne:true},"preferences.allowPlayInvites":{$ne:false}})
    .select("username image").limit(100).lean();
  if (!people.length) return [];
  const bySlug = new Map(games.map(g => [g.slug, g.genres]));
  const rows=await LibraryEntry.find({userId:{$in:people.map(p=>p._id)},$or:[{installed:true},{saved:true}]}).select("gameSlug userId").lean();
  const genresByPlayer = new Map<string, Set<string>>();
  for (const row of rows) {
    const user = String(row.userId);
    const matches = genresByPlayer.get(user) ?? new Set<string>();
    for (const genre of bySlug.get(row.gameSlug) ?? []) matches.add(genre);
    genresByPlayer.set(user, matches);
  }
  return people.flatMap(p=>{
    const key=String(p._id);
    const match = commonGenres(genres, [...(genresByPlayer.get(key) ?? [])]);
    return match.length ? [{id:key,username:String(p.username),image:avatarUrl(p.image,key),match}]:[];
  }).sort((a,b)=>b.match.length-a.match.length).slice(0,5);
}

export async function gameCircle(id:string|null,slug:string,edition:string) {
  await dbConnect();
  const [games,links,prefs,library,ranked]=await Promise.all([listGames(),id?listFriendsForUser(id):[],id?preferences().findOne({_id:id}):null,
    id?LibraryEntry.find({userId:id}).select("gameSlug installedEditions editionSlug").lean():[], similarGamesFor(slug)]);
  const bySlug=new Map(games.map(g=>[g.slug,g]));
  const rankedSlugs = new Set(ranked.map(game => game.slug));
  const owned = new Map<string, Set<string>>();
  for (const entry of library) {
    const key = String(entry.gameSlug);
    const installed = owned.get(key) ?? new Set<string>();
    for (const slug of entry.installedEditions ?? []) installed.add(slug);
    if (entry.editionSlug) installed.add(entry.editionSlug);
    owned.set(key, installed);
  }
  const genres=commonGenres(bySlug.get(slug)?.genres||[],library.flatMap(l=>bySlug.get(l.gameSlug)?.genres||[]));
  const friends=links.map(f=>({...f,id:String(f.id)}));
  const ids=friends.map(f=>f.id);
  const [sharing,allowed,near,editions]=await Promise.all([
    ids.length ? profileSettings().then(table => table.find({_id:{$in:ids}},{projection:{sharing:1}}).toArray()) : [],
    ids.length?User.find({_id:{$in:ids},disabled:{$ne:true},"preferences.appearOffline":{$ne:true},"preferences.hideActivityFromFriends":{$ne:true}}).select("preferences.allowPlayInvites").lean():[],
    id&&prefs?.area&&genres.length?recruits(id,prefs.area,genres,games):[],
    listEditionsForGames(games.filter(game => rankedSlugs.has(game.slug))),
  ]);
  const visible=new Map(allowed.map(u=>[String(u._id),u.preferences?.allowPlayInvites!==false]));
  // Only accepted friends survive the activity/privacy filters above. As on the
  // profile, a missing audience defaults to public and invalid values stay private.
  const audiences = new Map(sharing.map(row => [row._id, row.sharing]));
  const shared = ids.filter(key => visible.has(key) && canShareProfile(audiences.get(key), "friends"));
  const players = id && owned.has(slug) ? [...shared, id] : shared;
  const stats=players.length ? await TelemetryEvent.aggregate<{_id:{id:string;edition:string};ms:number}>([
    {$match:{...playerScope,...validEnd,userId:{$in:players},"properties.gameSlug":slug}},
    {$group:{_id:{id:"$userId",edition:{$ifNull:["$properties.editionSlug","official"]}},ms:{$sum:"$properties.durationMs"}}}
  ]).option({maxTimeMS:3000}).catch(()=>[]) : [];
  const timesByPlayer = new Map<string, {edition: string; minutes: number}[]>();
  for (const { _id, ms } of stats) {
    const times = timesByPlayer.get(_id.id) ?? [];
    times.push({ edition: _id.edition, minutes: Math.round(ms / 60000) });
    timesByPlayer.set(_id.id, times);
  }
  const friendCounts = new Map<string, number>();
  const roster = friends.map(f => {
    // A friend with two shared editions still counts as one player.
    for (const key of new Set(f.sharedGames.map(g => g.slug))) {
      if (rankedSlugs.has(key)) friendCounts.set(key, (friendCounts.get(key) ?? 0) + 1);
    }
    const active=f.presence.currentGameId===slug && (!edition || f.presence.currentEditionId===edition);
    const times = timesByPlayer.get(f.id) ?? [];
    const plays=active||times.some(t=>!edition||t.edition===edition)||f.sharedGames.some(g=>g.slug===slug&&(!edition||g.editionSlug===edition));
    return {id:f.id,username:f.username||"Player",image:avatarUrl(f.image,f.id),active,plays,times,online:f.presence.status!=="offline",invite:visible.get(f.id)===true};
  }).sort((a,b)=>Number(b.active)-Number(a.active)||Number(b.plays)-Number(a.plays)||Number(b.online)-Number(a.online));
  const pool:PickCard[]=[];
  for(const {slug:key,reason} of ranked){
    const g=bySlug.get(key);
    if(!g || key===slug)continue;
    const base={platforms:g.platforms,browserPlayable:g.browserPlayable,slug:key,title:g.title,cover:g.coverImage||undefined,reason,owned:owned.has(key),friends:friendCounts.get(key) ?? 0,genres:g.genres};
    pool.push(base);
    for(const e of editions.get(key)||[]){
      if(!isAlternateEdition(e)||e.visibility!=="public"||e.status!=="active"||owned.get(key)?.has(e.slug))continue;
      pool.push({...base,platforms:e.platforms?.length?e.platforms:g.platforms,edition:currentEditionSlug(g.slug,e.slug),title:e.name,cover:e.branding.heroImage||base.cover,reason:base.owned?"An edition of "+g.title+" in your library":"Edition of "+g.title});
    }
  }
  return {myPlaytime:myPlaytime(stats,id),signedIn:!!id,area:!!prefs?.area,hidden:prefs?.hidden||[],roster,near,pool};
}
export type Circle=Awaited<ReturnType<typeof gameCircle>>;
