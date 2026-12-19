"use client";
import {createContext,useContext,useState} from "react";
import {useFilteredGames} from "@/components/compatibility/useFilteredGames";
import {partyPicks} from "../../../public/library-owned/picks.mjs";
import {CoverImage} from "@/components/CoverImage";
import Link from "next/link";
type Social={recentGames?:string[];friends:{online:boolean;username:string;playing?:{slug:string;title:string}|null}[]};
const Change=createContext<(s:Social)=>void>(()=>{});
const Data=createContext<Social|null>(null);
export const useShareActivity=()=>useContext(Change);
export function HomeActivity({children}:{children:React.ReactNode}){
 const [value,set]=useState<Social|null>(null);
 return <Change.Provider value={set}><Data.Provider value={value}>{children}</Data.Provider></Change.Provider>;
}
export function GameNightRail({games}:{games:{title:string;slug:string;art?:string;party:boolean;count:number;genres:string[];platforms:string[];browserPlayable?:boolean;steamDeck?:boolean}[]}){
 const social=useContext(Data);
 const eligible=useFilteredGames(games);
 const bySlug=new Map(eligible.map(g=>[g.slug,g]));
 const picks=partyPicks(eligible,social);
 if(!picks.length)return null;
 return <section><div className="new-section-heading"><h2>{social?"Play together tonight":"Playing now"}</h2><Link href="/multiplayer">Find players →</Link></div>
   <div className="pb-picks">{picks.map(({slug,reason})=>{
      const game=bySlug.get(slug)!;
      return <Link href={"/games/"+slug} key={slug} className="pb-pick" title={game.title+" · "+reason}>
        <span className="relative">{game.title[0]}{game.art&&<CoverImage src={game.art} alt="" sizes="160px"/>}</span>
        <strong>{game.title}</strong><small>{reason}</small>
      </Link>;
   })}</div></section>;
}
