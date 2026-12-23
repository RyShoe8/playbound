import CatalogGame from "../models/CatalogGame";
import {storeProductIds,ownedStoreKey,ownedStoreSlug,type OwnedStoreGame} from "../ownedStoreGames";

// Exact catalog products only. Hints are attached to the response and never
// accepted from imports. A store product shared by two records is ambiguous.
export async function attachCatalogMatches(libraries:{games:OwnedStoreGame[]}[]){
  const ids:Record<string,Set<string>>={steam:new Set(),gog:new Set(),epic:new Set()};
  for(const {games} of libraries)for(const game of games){
    const key=ownedStoreKey(game.store);
    if(Object.hasOwn(ids,key)){
      ids[key].add(game.id);
      if(key==="epic")for(const alias of storeProductIds(game))ids.epic.add(alias.slice("custom-epic-".length));
    }
  }
  if(!ids.steam.size&&!ids.gog.size&&!ids.epic.size)return;
  const steam=[...ids.steam];
  const games=await CatalogGame.find({status:"published",$or:[
    {steamAppId:{$in:steam}},{"launcherInstall.steamAppId":{$in:steam}},
    {"externalIds.steam":{$in:steam}},{"externalIds.gog":{$in:[...ids.gog]}},{"externalIds.epic":{$in:[...ids.epic]}}
  ]}).select("slug externalIds steamAppId launcherInstall.steamAppId").lean<{
    slug:string;steamAppId?:string;externalIds?:Record<string,string>;launcherInstall?:{steamAppId?:string};
  }[]>();
  const links=new Map<string,string>();
  for(const game of games){
    const add=(store:string,id?:string)=>{
      if(!id||!ids[store].has(id))return;
      const key=ownedStoreSlug({store,id,title:""});
      links.set(key,links.has(key)&&links.get(key)!==game.slug?"":game.slug);
    };
    add("steam",game.steamAppId);
    add("steam",game.launcherInstall?.steamAppId);
    for(const provider of Object.keys(ids))add(provider,game.externalIds?.[provider]);
  }
  for(const {games} of libraries)for(const game of games){
    const matches=new Set(storeProductIds(game).map(id=>links.get(id)).filter(id=>id!==undefined));
    if(matches.size===1&&!matches.has(""))game.catalogSlug=[...matches][0];
  }
}
