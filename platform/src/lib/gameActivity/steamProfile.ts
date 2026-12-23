export type SteamSummary = {
  steamId:string; updated:number; games:number; minutes:number|null;
  // Absent on summaries saved before these were recorded; Refresh fills them in.
  played?:number; recent?:number|null;
  top:{id?:number; title:string; minutes:number}[];
};

/** Steam answered, but the profile or its game list is not public. */
export class SteamProfileHidden extends Error {}

const TOP_GAMES=50;
const minutesOf=(value:unknown)=>typeof value==="number" && Number.isSafeInteger(value) && value>=0 && value<100000000 ? value : null;

// Accept public profile links, never fetch a user-supplied URL.
export function steamIdentity(input:string) {
  const text=input.trim();
  const profile=/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(profiles|id)\/([a-zA-Z0-9_-]{2,64})\/?(?:[?#].*)?$/i.exec(text);
  const value=profile?.[2] || text;
  if (profile?.[1]?.toLowerCase()==="id") return { vanity:value };
  if (/^7656119\d{10}$/.test(value)) return { steamId:value };
  return null;
}

export function summarizeSteam(steamId:string, items:unknown[]) {
  const games=new Map<number,{id:number;title:string;minutes:number|null;recent:number}>();
  for (const item of items) {
    if (!item || typeof item!=="object") continue;
    const data=item as Record<string,unknown>;
    const id=data.appid;
    if (typeof id!=="number" || !Number.isSafeInteger(id) || id<=0 || games.has(id)) continue;
    const minutes=minutesOf(data.playtime_forever);
    const title=typeof data.name==="string" ? data.name.trim().slice(0,180) : "";
    // Steam leaves playtime_2weeks out for games not played in that window.
    games.set(id,{id,title,minutes,recent:minutesOf(data.playtime_2weeks) ?? 0});
  }
  if (!games.size) throw new SteamProfileHidden("No visible library");
  const visible=[...games.values()].filter((g):g is typeof g & {minutes:number}=>g.minutes!==null);
  return {
    steamId, updated:Date.now(), games:games.size,
    minutes:visible.length ? visible.reduce((n,g)=>n+g.minutes,0) : null,
    played:visible.filter(g=>g.minutes>0).length,
    recent:visible.length ? visible.reduce((n,g)=>n+g.recent,0) : null,
    top:visible.filter(g=>g.minutes>0 && g.title).sort((a,b)=>b.minutes-a.minutes).slice(0,TOP_GAMES)
      .map(({id,title,minutes})=>({id,title,minutes})),
  };
}

/** Keep unplayed games and games with private playtime out of the ranking, not out of Owned. */
export async function importSteamProfile(input:string, key:string, timeout=AbortSignal.timeout(12000)) {
  const identity=steamIdentity(input);
  if(!identity) throw new Error("Invalid profile");
  async function request(path:string, args:Record<string,string>){
    const url=new URL(path,"https://api.steampowered.com");
    url.search=new URLSearchParams({key,...args}).toString();
    const result=await fetch(url,{cache:"no-store",signal:timeout,redirect:"error"});
    if(!result.ok)throw new Error("Could not read Steam");
    return (await result.json())?.response;
  }
  const steamId=identity.steamId || (await request("/ISteamUser/ResolveVanityURL/v1/",{vanityurl:identity.vanity!}))?.steamid;
  if(typeof steamId!=="string" || !/^7656119\d{10}$/.test(steamId))throw new SteamProfileHidden("Unknown profile");
  const result=await request("/IPlayerService/GetOwnedGames/v1/",{steamid:steamId,include_appinfo:"1",include_played_free_games:"1"});
  if(!Array.isArray(result?.games))throw new SteamProfileHidden("No visible library");
  const steam=summarizeSteam(steamId,result.games);
  const titles=new Map<number,string>();
  for(const row of result.games){
    if(Number.isSafeInteger(row?.appid) && row.appid>0 && typeof row.name==="string" && row.name.trim()){
      titles.set(row.appid,row.name.trim().slice(0,256));
    }
  }
  if(!titles.size)throw new SteamProfileHidden("No visible titles");
  const games=[...titles].map(([id,title])=>({store:"Steam",id:String(id),title}));
  return {steam,games};
}
