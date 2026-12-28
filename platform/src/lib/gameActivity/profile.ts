import { awards, DAY, personal, type Play } from "./stats";
import { campaignTemplates } from "../events/campaignTemplates";
import type { Genre } from "../data/types";
import { careerHonors } from "../events/campaignHonors";
import type { Campaign } from "../events/campaign";

export type ProfileGame = {slug: string; title: string; coverImage?: string | null; genres?: readonly Genre[]};
export type ProfileEvent = Play & { slug: string; event: string };
export type PartyPair = { slug: string; party: string };

const gamerTitles: Record<Genre, string> = {
  Strategy: "Minister of Just One More Turn", RTS: "Emergency Barracks Architect",
  FPS: "Professional Corner Inspector", Racing: "Unlicensed Apex Hunter",
  Puzzle: "Certified Overthinker", RPG: "Side Quest Goblin",
  Roguelike: "Frequent Flyer at the Respawn Desk", Simulation: "Part-Time Reality Manager",
  Platformer: "Gravity’s Favorite Customer", Sandbox: "Chief Hole Digger",
  "Tower Defense": "Director of Traffic Cones", Space: "Intergalactic Parking Attendant",
  Arcade: "Quarter Goblin", MMO: "Guild Snack Coordinator",
  Survival: "Executive Stick Collector", Shooter: "Barrel Safety Inspector",
  Action: "Department of Explosions", Adventure: "Suspicious Wall Inspector",
  Sports: "Armchair All-Star", Fighting: "Button Masher Emeritus",
  "Social Deduction": "Extremely Trustworthy Crewmate", "Deck Builder": "Cardboard Alchemist",
  Idle: "Employee of the AFK Month", Horror: "Closet Quality Inspector",
  Stealth: "Crouching Enthusiast", "Immersive Sim": "Air Duct Real Estate Agent",
  MOBA: "Lane Change Specialist", "Party Game": "Chaos Coordinator",
  Pinball: "Flipper Whisperer", Fantasy: "Licensed Dragon Botherer",
};

// Divide each session across distinct genre tags so a game with many tags
// has exactly the same weight as a single-genre game played for as long.
export function playStyle(games: { total: number; genres?: readonly Genre[] }[]) {
  const totals = new Map<Genre, number>();
  for (const {total, genres} of games) {
    if (!(total > 0)) continue;
    const tags = new Set(genres?.filter(tag => Object.hasOwn(gamerTitles,tag)));
    for (const tag of tags) totals.set(tag, (totals.get(tag) ?? 0) + total / tags.size);
  }
  const ranked = Array.from(totals, ([genre, ms]) => ({genre, ms:Math.round(ms)}))
    .sort((a,b) => b.ms-a.ms);
  if (!ranked.length) return null;
  const [first, second] = ranked;
  const mixed = second && second.ms >= first.ms * 0.75;
  const pair = mixed ? [first.genre, second.genre].sort().join("/") : "";
  const doubles: Record<string,string> = {
    "RPG/Strategy": "Turn-Based Loot Goblin", "FPS/Racing": "Drive-By Barrel Inspector",
    "Simulation/Strategy": "Spreadsheet Warlord", "Adventure/RPG": "Main Quest Avoidance Champion",
    "FPS/RTS": "Frontline Micromanager", "Sandbox/Survival": "Chief Tree Puncher",
    "Fantasy/RPG": "Level 99 Potion Hoarder", "RPG/Simulation": "Dungeon Zoning Commissioner",
  };
  return { title: doubles[pair] ?? gamerTitles[first.genre], genres: ranked };
}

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
    const key = b.id.split(":")[0];
    const campaign = campaignTemplates.find(item => item.key === key);
    return {...b, label:campaign?.name ?? key, slug:key, campaign:true,
      gameSlug:campaign?.gameSlug, gameTitle:campaign && catalog.get(campaign.gameSlug)?.title};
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
    style:playStyle(played.map(g => ({total:g.total, genres:catalog.get(g.slug)?.genres}))),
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
