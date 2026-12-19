// Only allow explicitly registered, read-only host operations. The request
// contains neither a filesystem path nor a client-selected game or module.
import {checkRateLimit} from "@/lib/discussion/rateLimit";
import {filesOnHost} from "@/lib/gameHost/client";
const readers=new Map<string,{action:string;collections:string[]}>([
  ["ark-survival-evolved",{action:"ark-companion",collections:["tames","tribes","warnings"]}],
]);
export async function readWorldPanel(serverId:string,recipe:string){
  const reader=readers.get(recipe);
  if(!reader)return {error:"No save reader for this game.",status:400 as const};
  if(!(await checkRateLimit("world-panel:"+serverId,{max:4,windowMs:60000})).ok)
    return {error:"Please wait a minute before reading another snapshot.",status:429 as const};
  const snapshot=await filesOnHost(serverId,{gameSlug:recipe,action:reader.action});
  if(!snapshot.ok || !reader.collections.every(k=>Array.isArray(snapshot.data[k])))
    return {error:"No readable snapshot yet. Check that the server has saved its world.",status:409 as const};
  return {data:snapshot.data};
}
