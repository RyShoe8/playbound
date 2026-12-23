"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Play, LoaderCircle} from "@/components/icons";

type Clip = { state?:"preparing"|"ready"; seconds?:number; poster?:string; url?:string };
export function CampaignHighlights({id,index}:{id:string;index:number}){
  const root=useRef<HTMLDivElement>(null);
  const media=useRef<HTMLVideoElement>(null);
  const [clip,show]=useState<Clip>({});
  const [notice,message]=useState("");
  const [busy,wait]=useState(false);
  const [confirm,ask]=useState(false);
  const latest=useRef(0);
  const request=useCallback(async(action:"status"|"watch"|"remove")=>{
    const r=await fetch("/api/campaigns/highlights",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({id,index,action}),cache:"no-store"});
    if(!r.ok)throw Error();
    return await r.json() as Clip;
  },[id,index]);
  useEffect(()=>{
    const disclosure=root.current?.closest("details");
    if(!disclosure)return;
    if(location.hash==="#highlights-"+index){
      disclosure.open=true;
      disclosure.scrollIntoView({block:"nearest"});
    }
    let closed=false;
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      clearTimeout(timer);
      if(!disclosure?.open||document.hidden){media.current?.pause();return;}
      try{
        const version=latest.current;
        const data=await request("status");
        if(closed||version!==latest.current||!disclosure.open)return;
        show(old=>data.state==="ready"?{...data,url:old.url}:data);
        if(data.state==="preparing")timer=setTimeout(refresh,30000);
      }catch{/* A missing video must never interrupt the chapter. */}
    }
    const pause=()=>media.current?.pause();
    void refresh();
    disclosure.addEventListener("toggle",refresh);
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("pagehide",pause);
    return ()=>{
      closed=true;clearTimeout(timer);pause();
      disclosure.removeEventListener("toggle",refresh);
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener("pagehide",pause);
    };
  },[request,index]);
  async function act(action:"watch"|"remove"){
    latest.current++;
    wait(true);
    message("");
    try{
      const data=await request(action);
      if(action==="remove"||!data.url){show({});return;}
      if(!root.current?.closest("details")?.open||document.hidden)return;
      show({...clip,url:data.url});
    }catch{message("Couldn’t load highlights. Try again.");}
    finally{wait(false);ask(false);}
  }
  return <div ref={root} id={"highlights-"+index} className="empty:hidden">
    {clip.state&&<div className="max-w-2xl overflow-hidden rounded-xl border border-border bg-background/70">
      {clip.state==="preparing"?<p className="flex items-center gap-2 p-3 text-sm">
        <LoaderCircle size={16} className="motion-safe:animate-spin"/>Making highlights</p>:
        clip.url?<video ref={media} controls playsInline autoPlay preload="metadata" className="aspect-video w-full"
          aria-label={"Chapter "+(index+1)+" highlights"} src={clip.url} poster={clip.poster}
          onError={()=>{show({...clip,url:undefined});message("Video unavailable. Try reopening it.");}}/>:
        <button disabled={busy} type="button" onClick={()=>void act("watch")}
          className="relative flex aspect-video w-full items-end overflow-hidden bg-black text-white">
          {/* Private signed images must never enter the shared optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={clip.poster} referrerPolicy="no-referrer" alt={`Campaign chapter ${index+1} preview`} className="absolute inset-0 size-full object-cover"/>
          <span className="relative flex w-full flex-wrap items-center gap-2 bg-gradient-to-t from-black to-transparent p-4 pt-10 text-sm font-bold">
            <Play size={18} fill="currentColor"/>Watch highlights · {Math.round(clip.seconds??0)}s</span>
        </button>}
      <div className="flex flex-wrap items-center justify-between gap-1 px-3 text-xs text-muted-foreground">
        {confirm?<><span>Remove for everyone?</span>
          <button className="min-h-11 px-2" disabled={busy} onClick={()=>void act("remove")}>Remove</button>
          <button className="min-h-11 px-2" onClick={()=>ask(false)}>Cancel</button></>:
          <><span>30 days · <a href="/profile" className="underline">Manage sharing in My profile</a></span><button className="min-h-11 px-2" onClick={()=>ask(true)}>Remove video</button></>}
      </div>
      {notice&&<p role="status" className="px-3 pb-2 text-sm">{notice}</p>}
    </div>}
  </div>;
}
