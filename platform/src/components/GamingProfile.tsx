"use client";
import { useEffect, useRef } from "react";
import { canOptimizeImage } from "@/lib/imageHosts";
import { useRouter } from "next/navigation";
import { mountGamingProfile, mountMissionRecaps, campaignAwards } from "../../public/library-owned/gamingProfile.mjs";
import { mountRetro } from "../../public/library-owned/retroProfile.mjs";
import { ACHIEVEMENT_ICONS } from "@/lib/gameActivity/achievementIcons";
import type { SharedGamingProfile } from "@/lib/gameActivity/sharedProfile";
import type { CampaignHonor } from "@/lib/events/campaignHonors";

async function request(url:string, body?:Record<string,unknown>) {
  const response=await fetch(url,{
    method:body?"POST":"GET",cache:"no-store",headers:{"Content-Type":"application/json"},
    body:body?JSON.stringify(body):undefined,
  });
  return response.json();
}

export function GamingProfile({shared}:{shared?:SharedGamingProfile}) {
  const root=useRef<HTMLDivElement>(null);
  const router=useRouter();
  useEffect(()=>{
    const host=root.current!;
    void mountGamingProfile(host,{
      icons:ACHIEVEMENT_ICONS, shared,
      recaps:body=>request("/api/campaigns/profile-recaps",body),
      request:async body=>{
        const reply=await request("/api/me/gaming-profile?offset="+(-new Date().getTimezoneOffset()),body);
        if(body && body.action!=="platformGame" && !reply.error)router.refresh();
        return reply;
      },
      retro:(el,onUser)=>mountRetro(el,async action=>{
        const result=await request("/api/library/retro-profile",action);
        if(!result.error)onUser?.(result.user);
        return result;
      }),
      achievementLink:true,
      reviewGame:(slug,edition)=>router.push("/games/"+encodeURIComponent(slug)+(edition?"/editions/"+encodeURIComponent(edition):"")),
      sessionImage:src=>canOptimizeImage(src)?"/_next/image?url="+encodeURIComponent(src)+"&w=1080&q=75":undefined,
      openGame:slug=>router.push("/games/"+encodeURIComponent(slug)+"?tab=achievements"),
      openCampaign:()=>router.push("/events"),
      openStores:()=>router.push("/library?view=owned"),
      downloadExtension:()=>{
        const link=document.createElement("a");
        link.href="/library-owned/PlayBoundLibrary.pext";
        link.download="PlayBoundLibrary.pext";
        link.click();
      },
    });
    return ()=>host.replaceChildren();
  },[router,shared]);
  return <div ref={root} className="gp-profile" aria-label="Gaming stats" role="region" />;
}

export function PublicMissionRecaps({username}:{username:string}) {
  const root=useRef<HTMLElement>(null);
  useEffect(()=>{
    const host=root.current!;
    void mountMissionRecaps(host,action=>request("/api/campaigns/profile-recaps",{...action,profile:username}));
    return ()=>host.replaceChildren();
  },[username]);
  return <section key={username} ref={root} aria-label="Mission recaps" className="gp-recaps" />;
}

export function CampaignAchievements({badges,preview=false}:{badges:CampaignHonor[];preview?:boolean}) {
  const root=useRef<HTMLElement>(null);
  useEffect(()=>{campaignAwards(root.current!,badges,ACHIEVEMENT_ICONS,preview)},[badges,preview]);
  return <section className="gp-campaign" aria-label="Campaign achievements" ref={root}/>;
}
