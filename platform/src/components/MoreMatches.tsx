import {listMods} from "@/lib/mods";
import {listPublicEvents} from "@/lib/events/service";
import {listDiscoverableGames} from "@/lib/access/discover";
import Link from "next/link";

export async function MoreMatches({query}:{query:string}){
 const key=query.trim().toLowerCase();
 if(key.length<2)return null;
 const [mods,events,games]=await Promise.all([
   listMods({view:"card"}).catch(()=>[]),
   listPublicEvents({limit:80}).catch(()=>[]),
   listDiscoverableGames().catch(()=>[])
 ]);
 const allowed=new Set(games.map(g=>g.slug));
 function group(label:string,items:{title:string;href:string}[]){
   const matches=items.filter(item=>item.title?.toLowerCase().includes(key)).slice(0,6);
   if(!matches.length)return null;
   return <section><h2 className="text-lg font-bold mb-2">{label}</h2><div className="flex flex-wrap gap-2">{matches.map(hit=><Link key={hit.href} href={hit.href} className="new-button">{hit.title}</Link>)}</div></section>;
 }
 return <>
  {group("Go to",Object.entries({profile:"Profile settings",library:"Library",friends:"Friends",multiplayer:"Multiplayer",servers:"Servers",mods:"Mods",events:"Events"}).map(([path,title])=>({title,href:"/"+path})))}
  {group("Upcoming events",events.filter(e=>!e.gameSlug||allowed.has(e.gameSlug)).map(e=>({title:e.title,href:"/events/"+e.id})))}
  {group("Mods",mods.filter(m=>allowed.has(m.baseGameSlug)).map(m=>({title:m.title,href:"/mods/"+m.slug})))}
 </>;
}
