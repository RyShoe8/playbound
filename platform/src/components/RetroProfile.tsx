"use client";
import {useEffect,useRef} from "react";
import {mountRetro} from "../../public/library-owned/retroProfile.mjs";
async function request(action?:Record<string,unknown>){
  const awards=action?.action==="awards";
  const res=await fetch(awards?"/api/library/retro-achievements":"/api/library/retro-profile",{
    cache:"no-store",method:action?"POST":"GET",headers:{"Content-Type":"application/json"},
    body:action?JSON.stringify(awards?{user:action.user,game:action.game}:action):undefined
  });
  return res.json();
}
export function RetroProfile({slug,title}:{slug?:string;title?:string}){
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>mountRetro(root.current!,request,slug,title),[slug,title]);
  return <div ref={root}/>;
}
