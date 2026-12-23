export type SteamSummary = {
  steamId:string; updated:number; games:number; minutes:number|null;
  top:{title:string; minutes:number}[];
};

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
  const games=new Map<number,{title:string;minutes:number|null}>();
  for (const item of items) {
    if (!item || typeof item!=="object") continue;
    const data=item as Record<string,unknown>;
    const id=data.appid;
    if (typeof id!=="number" || !Number.isSafeInteger(id) || id<=0 || games.has(id)) continue;
    const value=data.playtime_forever;
    const minutes=typeof value==="number" && Number.isSafeInteger(value) && value>=0 && value<100000000 ? value : null;
    const title=typeof data.name==="string" ? data.name.trim().slice(0,180) : "";
    games.set(id,{title,minutes});
  }
  if (!games.size) throw new Error("No visible library");
  const visible=[...games.values()].filter((g):g is {title:string; minutes:number}=>g.minutes!==null);
  return {
    steamId, updated:Date.now(), games:games.size,
    minutes:visible.length ? visible.reduce((n,g)=>n+g.minutes,0) : null,
    top:visible.filter(g=>g.minutes>0 && g.title).sort((a,b)=>b.minutes-a.minutes).slice(0,5),
  };
}

export async function importSteamProfile(input:string, key:string):Promise<SteamSummary> {
  const identity=steamIdentity(input);
  if(!identity) throw new Error("Invalid profile");
  const timeout=AbortSignal.timeout(12000);
  async function request(path:string, args:Record<string,string>){
    const url=new URL(path,"https://api.steampowered.com");
    url.search=new URLSearchParams({key,...args}).toString();
    const result=await fetch(url,{cache:"no-store",signal:timeout,redirect:"error"});
    if(!result.ok)throw new Error("Could not read Steam");
    return (await result.json())?.response;
  }
  const steamId=identity.steamId || (await request("/ISteamUser/ResolveVanityURL/v1/",{vanityurl:identity.vanity!}))?.steamid;
  if(typeof steamId!=="string" || !/^7656119\d{10}$/.test(steamId))throw new Error("Invalid profile");
  const result=await request("/IPlayerService/GetOwnedGames/v1/",{steamid:steamId,include_appinfo:"1",include_played_free_games:"1"});
  if(!Array.isArray(result?.games))throw new Error("No visible library");
  return summarizeSteam(steamId,result.games);
}
