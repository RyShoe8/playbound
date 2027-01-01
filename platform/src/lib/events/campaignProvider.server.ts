import { z } from "zod";
import type { Recording } from "./campaignReaders";

const dotaId = z.string().regex(/^[1-9]\d{0,14}$/);
const leagueRegion = z.enum(["americas","asia","europe","sea"]);
const leagueId = z.string().regex(/^[A-Z0-9]{2,6}_\d{1,18}$/);

export function checkLookupId(game: string, match: string, region?: string) {
  if (game === "dota-2") return dotaId.parse(match);
  if (game === "league-of-legends") {
    leagueRegion.parse(region);
    return leagueId.parse(match);
  }
  throw Error("Unknown match provider");
}

// Provider hosts are fixed here. Never send Riot credentials to a caller URL.
export async function fetchSeriesMatch(game:string,match:string,region?:string):Promise<Recording>{
  const headers:Record<string,string>={Accept:"application/json"};
  let url:string;
  if(game==="dota-2"){
    const id=checkLookupId(game,match);
    url="https://api.opendota.com/api/matches/"+id;
  } else if(game==="league-of-legends"||game==="valorant"){
    const league=game==="league-of-legends";
    const shard=league?leagueRegion.parse(region)
      :z.enum(["ap","br","eu","kr","latam","na"]).parse(region);
    const id=league?leagueId.parse(match):z.string().uuid().parse(match);
    const key=league?process.env.RIOT_LOL_API_KEY:process.env.RIOT_VAL_API_KEY;
    if(!key)throw Error("Provider access is not configured");
    headers["X-Riot-Token"]=key;
    url="https://"+shard+".api.riotgames.com/"+(league?"lol/match/v5":"val/match/v1")+"/matches/"+id;
  } else throw Error("A trusted host recording is required");
  const response=await fetch(url,{headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error("Match lookup returned HTTP "+response.status);
  return {kind:"provider",body:await response.json()};
}
