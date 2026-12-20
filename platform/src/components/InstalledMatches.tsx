import {getServerSession} from "next-auth/next";
import {rankGames} from "../../public/library-owned/gameSearch.mjs";
import {authOptions} from "@/lib/auth";
import dbConnect from "@/lib/db";
import LibraryEntry from "@/lib/models/LibraryEntry";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";
import Link from "next/link";
export async function InstalledMatches({query,games}:{query:string;games:{slug:string;title:string}[]}){
 const userId=(await getServerSession(authOptions))?.user?.id;
 if(!userId)return null;
 const norm=(s:string)=>s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu,"");
 const key=norm(query);
 if(!key)return null;
 try{
   await dbConnect();
   const [rows,devices]=await Promise.all([
     LibraryEntry.find({userId,installed:true}).select("gameSlug -_id").lean<{gameSlug:string}[]>(),
     ImportedDeviceLibrary.find({userId}).select("games -_id").lean<{games:{slug:string;title:string}[]}[]>()
   ]);
   const installed=new Set(rows.map(g=>g.gameSlug));
   const matches=new Map<string,{slug:string;title:string}>();
   for(const game of rankGames([...games.filter(g=>installed.has(g.slug)),...devices.flatMap(d=>d.games||[])],query,{titlesOnly:true})){
     if(!game.title||!game.slug)continue;
     if(!matches.has(norm(game.title)))matches.set(norm(game.title),game);
   }
   if(!matches.size)return null;
   return <section><h2 className="text-lg font-bold mb-3">Installed on your devices</h2><div className="flex flex-wrap gap-2">{[...matches.values()].slice(0,12).map(game=>
     <Link key={game.slug} href={"/library?game="+encodeURIComponent(game.slug)} className="new-button">{game.title} →</Link>)}</div></section>;
 }catch{return null;}
}
