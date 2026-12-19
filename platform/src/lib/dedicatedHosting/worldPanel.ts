// Only allow explicitly registered, read-only host operations. The request
// contains neither a filesystem path nor a client-selected game or module.
import {checkRateLimit} from "@/lib/discussion/rateLimit";
import {minecraftLevel} from "./minecraftLevel";
import {filesOnHost} from "@/lib/gameHost/client";
const readers=new Map<string,{action:string;collections:string[]}>([
  ["ark-survival-evolved",{action:"ark-companion",collections:["tames","tribes","warnings"]}],
]);
for(const key of ["terraria","project-zomboid","luanti","7-days-to-die","satisfactory","valheim","factorio","mindustry","core-keeper","palworld","enshrouded","dont-starve-together","barotrauma","necesse","openttd","freeciv","unturned"]){
  readers.set(key,{action:"save-summary",collections:["markers","events","warnings"]});
}
const playerId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export async function readWorldPanel(serverId:string,recipe:string,player?:unknown){
  if(player!==undefined && (recipe!=="minecraft-java" || typeof player!=="string" || (player!=="list" && !playerId.test(player))))
    return {error:"Invalid player selection.",status:400 as const};
  const reader=readers.get(recipe);
  const minecraft=recipe==="minecraft-java" || recipe==="minecraft-bedrock";
  if(!reader&&!minecraft)return {error:"No save reader for this game.",status:400 as const};
  if(!(await checkRateLimit("world-panel:"+serverId,{max:4,windowMs:60000})).ok)
    return {error:"Please wait a minute before reading another snapshot.",status:429 as const};
  if(!reader){
    if(player==="list"){
      const result=await filesOnHost(serverId,{gameSlug:recipe,action:"list",path:"playerdata"});
      if(!result.ok || !Array.isArray(result.data.entries))return {error:"No readable player saves yet.",status:409 as const};
      const players=result.data.entries.filter(row=>row && !row.directory && typeof row.name==="string" && row.name.endsWith(".dat") && playerId.test(row.name.slice(0,-4)))
        .map(row=>row.name.slice(0,-4)).sort();
      return {data:{players}};
    }
    if(typeof player==="string"){
      const file=await filesOnHost(serverId,{gameSlug:recipe,action:"read",path:"playerdata/"+player+".dat"});
      if(file.ok && typeof file.data.contentBase64==="string"){
        try{return {data:await minecraftLevel(file.data.contentBase64,false,true)}}catch{/* truncated or unsupported */}
      }
      return {error:"Could not read the saved inventory.",status:409 as const};
    }
    const level=await filesOnHost(serverId,{gameSlug:recipe,action:"read",path:"level.dat"});
    if(level.ok && typeof level.data.contentBase64==="string"){
      try{return {data:{...await minecraftLevel(level.data.contentBase64,recipe==="minecraft-bedrock"),canInspect:recipe==="minecraft-java"}};}
      catch{/* A save may still be rotating. Do not expose parser internals. */}
    }
    return {error:"No readable level.dat. Refresh after the next world save.",status:409 as const};
  }
  const snapshot=await filesOnHost(serverId,{gameSlug:recipe,action:reader.action});
  if(!snapshot.ok || !reader.collections.every(k=>Array.isArray(snapshot.data[k])))
    return {error:"No readable snapshot yet. Check that the server has saved its world.",status:409 as const};
  return {data:snapshot.data};
}
