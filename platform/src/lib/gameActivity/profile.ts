import { awards, DAY, personal, type Play } from "./stats";
import {routeFor} from "../events/campaignRoutes";
import { careerHonors } from "../events/campaignHonors";
import type { Campaign } from "../events/campaign";

export type ProfileGame = {slug: string; title: string; coverImage?: string | null};
export type ProfileEvent = Play & { slug: string; event: string };
export type PartyPair = { slug: string; party: string };

export function buildProfile(games: ProfileGame[], plays: ProfileEvent[], shared: PartyPair[],
  runs: Campaign[], viewer: string, offset = 0, now = Date.now()) {
  const catalog = new Map(games.map(game => [game.slug, game]));
  const grouped = new Map<string, { starts: Play[]; ends: Play[]; saved: boolean }>();
  for (const row of plays) {
    if (!catalog.has(row.slug)) continue;
    const group = grouped.get(row.slug) ?? { starts: [], ends: [], saved: false };
    if (row.event === "save_operation") group.saved = true;
    else if (row.event === "game_ended" || row.event === "game_finished") group.ends.push(row);
    else group.starts.push(row);
    grouped.set(row.slug, group);
  }
  // Count a confirmed party once overall, even when it plays multiple games.
  const parties = new Set(shared.map(pair => pair.party));
  const byGame = new Map<string, Set<string>>();
  for (const {slug, party} of shared) {
    const ids = byGame.get(slug) ?? new Set<string>();
    ids.add(party);
    byGame.set(slug, ids);
  }
  const today = Math.floor((now + offset*60000) / DAY);
  const library = Array.from(grouped, ([slug, group]) => {
    const game = catalog.get(slug)!;
    const p = personal(group.starts, group.ends, today, offset);
    const together = byGame.get(slug) ?? new Set<string>();
    return { slug, title: game.title, cover: game.coverImage || null, total:p.total, best:p.best,
      sessions:p.sessions, parties:together.size, last:p.last,
      badges: awards(p,together.size,group.saved).filter(b => b.unlocked).map(b => ({
        name:b.name, glyph:b.glyph, tier:b.tier, description:b.description
      })) };
  }).sort((a,b) => b.total-a.total || (b.last??0)-(a.last??0) || a.title.localeCompare(b.title));
  const campaign = careerHonors(runs,viewer).filter(a=>a.unlocked);
  const podium = library.flatMap(game => game.badges.map(b=>({...b, label:game.title, slug:game.slug, campaign:false})));
  const medals = [...campaign.map(b=>{
    const route=routeFor(b.id.split(":")[0]);
    return {...b,label:route?.story.title??(b.id.startsWith("dead-letter:")?"Dead Letter":"Northline"),
      slug:route?.key??(b.id.startsWith("dead-letter:")?"dead-letter":"northline"),campaign:true};
  }), ...podium];
  const tiers = {bronze:0, silver:0, gold:0, platinum:0};
  for (const badge of medals) tiers[badge.tier]++;
  const played = library.filter(g=>g.sessions || g.total);
  // A relative rank is sufficient for the Recent tab. Never expose exact
  // session timestamps in a friend-facing response.
  const recency = new Map([...played].sort((a,b)=>(a.last??0)-(b.last??0)).map((game,index)=>[game.slug,index+1]));
  return {
    games:played.length, total:played.reduce((n,g)=>n+g.total,0),
    sessions:played.reduce((n,g)=>n+g.sessions,0), best:played.reduce((n,g)=>Math.max(n,g.best),0),
    parties:parties.size, tiers, medals,
    library:played.map(({slug,title,cover,total,sessions,badges})=>({slug,title,cover,total,sessions,last:recency.get(slug)!,earned:badges.length})),
  };
}
export type GamingProfile = ReturnType<typeof buildProfile>;

export const profileAudiences = ["public", "friends", "private"] as const;
export type ProfileAudience = typeof profileAudiences[number];

// Missing means the player hasn't chosen yet. Never widen an invalid saved setting.
export function profileAudience(value: unknown): ProfileAudience {
  if (value === undefined || value === "public") return "public";
  return value === "friends" ? "friends" : "private";
}

export function canShareProfile(scope:unknown, friendship:string, prefs?:{
  appearOffline?:boolean; hideActivityFromFriends?:boolean;
}) {
  if (friendship === "blocked" || prefs?.appearOffline || prefs?.hideActivityFromFriends) return false;
  const audience = profileAudience(scope);
  return audience === "public" || (audience === "friends" && friendship === "friends");
}
