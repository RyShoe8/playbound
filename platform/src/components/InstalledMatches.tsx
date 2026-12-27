import {getServerSession} from "next-auth/next";
import {rankGames} from "../../public/library-owned/gameSearch.mjs";
import {authOptions} from "@/lib/auth";
import dbConnect from "@/lib/db";
import {ownedSources} from "@/lib/library/ownedSources";
import {uniqueOwnedStoreGames,ownedStoreSlug,storeProductIds} from "@/lib/ownedStoreGames";
import LibraryEntry from "@/lib/models/LibraryEntry";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";
import Link from "next/link";
import type {ReactNode} from "react";
export async function InstalledMatches({query,games,fallback=null}:{query:string;games:{slug:string;title:string}[];fallback?:ReactNode}){
 const userId=(await getServerSession(authOptions))?.user?.id;
 if(!userId)return fallback;
 const norm=(s:string)=>s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu,"");
 const key=norm(query);
 if(!key)return fallback;
 const matches=new Map<string,{slug:string;title:string}>();
 const pending=new Map<string,{slug:string;title:string}>();
 try{
   await dbConnect();
   const [rows,devices,stores]=await Promise.all([
     LibraryEntry.find({userId,installed:true}).select("gameSlug -_id").lean<{gameSlug:string}[]>(),
     ImportedDeviceLibrary.find({userId}).select("games -_id").lean<{games:{slug:string;title:string}[]}[]>(),
     ownedSources(userId,false).catch(()=>({libraries:[]}))
   ]);
   const installed=new Set(rows.map(g=>g.gameSlug));
   for(const game of rankGames([...games.filter(g=>installed.has(g.slug)),...devices.flatMap(d=>d.games||[])],query,{titlesOnly:true})){
     if(!game.title||!game.slug)continue;
     if(!matches.has(norm(game.title)))matches.set(norm(game.title),game);
   }
   // An installed ID alone is not a visible result. A synced store title can
   // still match when the installed row has no title of its own.
   const products=new Set([...matches.values()].map(game=>game.slug));
   for(const game of uniqueOwnedStoreGames(stores.libraries)){
     const id=ownedStoreSlug(game),slug=game.catalogSlug||id;
     if(matches.has(norm(game.title)))continue;
     if(storeProductIds(game).some(product=>products.has(product))||products.has(slug))continue;
     if(installed.has(slug)||installed.has(id)){
       if(rankGames([game],query,{titlesOnly:true}).length)matches.set(norm(game.title),{slug,title:game.title});
     }else pending.set(slug,{slug,title:game.title});
   }
 }catch{return fallback;}
 const owned=rankGames([...pending.values()],query,{titlesOnly:true}).slice(0,12);
 if(!owned.length&&!matches.size)return fallback;
 return <>{owned.length>0&&<section><h2 className="text-lg font-bold mb-3">In your store libraries</h2>
     <div className="flex flex-wrap gap-2">{owned.map(game=>
       <Link key={game.slug} className="new-button" href={"/library?view=owned&game="+encodeURIComponent(game.slug)}>{game.title} →</Link>)}</div>
   </section>}
   {matches.size>0&&<section><h2 className="text-lg font-bold mb-3">Installed on your devices</h2><div className="flex flex-wrap gap-2">{[...matches.values()].slice(0,12).map(game=>
     <Link key={game.slug} href={"/library?game="+encodeURIComponent(game.slug)} className="new-button">{game.title} →</Link>)}</div></section>}</>;
}
