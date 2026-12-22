"use client";
import {useEffect,useRef} from "react";
import {useRouter} from "next/navigation";
import type {competitionView} from "@/lib/events/competition";
import {mountCompetition} from "../../../public/library-owned/competition.mjs";
export function MatchBoard({eventId,data}:{eventId:string;data:Awaited<ReturnType<typeof competitionView>>}){
  const ref=useRef<HTMLElement>(null);
  const router=useRouter();
  useEffect(()=>{
    if(!ref.current)return;
    mountCompetition(ref.current,data,async (command:Record<string,unknown>)=>{
      const res=await fetch("/api/events/"+eventId+"/tournament",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(command)});
      const body=await res.json();
      if(!res.ok)throw Error(body.error||"Could not update the match.");
      if(body.roomId)router.push("/party/"+body.roomId);
      else router.refresh();
    });
  },[data,eventId,router]);
  return <section ref={ref} aria-label="Tournament bracket" className="pb-competition"/>;
}