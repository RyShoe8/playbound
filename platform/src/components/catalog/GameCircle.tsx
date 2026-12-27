"use client";

import { PartyLink } from "@/components/friends/PartyWorkspace";
import Link from "next/link";
import Image from "next/image";
import { isBaseEditionSlug } from "@/lib/playTogether/editionMatch";
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { CatalogShelf } from "./CatalogShelf";
import { usePartyStore } from "@/stores/partyStore";
import type { Circle } from "@/lib/recommendations/circle";
import { selectPicks, type PickCard } from "@/lib/recommendations/selection";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import type { GameServer } from "@/lib/servers/types";
import type { RoomCard } from "@/lib/multiplayer/directory";
import type { PublicPartyPayload } from "@/lib/playTogether/party";
import { Users, Server, Gamepad2, X } from "@/components/icons";

type Props={slug:string;edition?:string;name:string;online:boolean;party:boolean;directory:boolean;children?:React.ReactNode};
type Person=Circle["roster"][number];
type Offer={plan:"arena"|"forge"|"orbit";support:string;name:string;key:string;pilot:boolean};
const products={
  arena:["Arena","Rent a server. PlayBound runs the hardware.","M3 21 13 3h6l10 18h-7l-6-11-6 11Zm10 0 3-5 3 5Z"],
  forge:["Forge","Use a computer or VPS you control.","M2 4h28l-5 7h-9v3h5v4H10v-4h3v-3H7Zm6 16h16v3H8Z"],
  orbit:["Orbit","Connect Amazon Lightsail. AWS bills you separately.","M16 3a10 10 0 1 0 0 20 10 10 0 0 0 0-20M1 20Q16 16 31 4Q28 17 1 20"]
};
async function request(url:string,body?:unknown,method="POST") {
  const response=await fetch(url,{cache:"no-store",...(!body?{signal:AbortSignal.timeout(15000)}:{}),...(body?{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
  const data=await response.json();
  if(!response.ok)throw Error(data?.error || data?.results?.[0]?.error || "Please try again.");
  return data;
}
function Portrait({person}:{person:Pick<Person,"username"|"image">}){
  return <span className="pb-avatar">{person.image?<Image unoptimized src={person.image} alt={person.username+" profile picture"} width={40} height={40}/>:person.username.slice(0,1).toUpperCase()}</span>;
}
function path(g:PickCard){return "/games/"+g.slug+(g.edition?"/editions/"+g.edition:"");}

export function GameCircle({slug,edition,name,online,party:canParty,directory,children}:Props) {
  const [data,set]=useState<Circle>();
  const [busy,working]=useState(false);
  const [notice,say]=useState("");
  const [offers,setOffers]=useState<Offer[]>([]);
  const [profile,select]=useState("");
  const [friends,expand]=useState(false);
  const [hidden,hide]=useState<string[]>([]);
  const [playtimeSlot, setPlaytimeSlot] = useState<HTMLElement|null>(null);
  const [panel,pickPanel]=useState<HTMLElement|null>(null);
  const [mode,sort]=useState<"similar"|"friends"|"library">("similar");
  const [planned,plan]=useState<Record<string,string>>({});
  const [recommend,setRecommend]=useState<{target:string;title:string;friend?:string}>();
  const [parties,setParties]=useState<PublicPartyPayload[]>([]);
  const [rooms,setRooms]=useState<RoomCard[]>([]);
  const [invites,setInvites]=useState<{id:string;senderUsername:string;partyId?:string}[]>([]);
  const [checked,setChecked]=useState(false);
  const activeParty=usePartyStore(s=>s.activeParty);
  const {device,mode:platform}=useCompatibilityFilter();
  const params=new URLSearchParams({game:slug,...(edition?{edition}:{})}).toString();
  const url="/api/games/"+slug+"/circle?"+params;
  const here="/games/"+slug+(edition?"/editions/"+edition:"");
  const hub=activeParty?"/party/"+activeParty.id:"/multiplayer?section=servers&"+params;
  useEffect(()=>{
    let current=true;
    queueMicrotask(()=>{if(current)pickPanel(document.getElementById("game-picks"));});
    let loading=false;
    async function load(){
      if(loading)return;
      loading=true;
      try {
        const circle:Circle=await request(url);
        if(!current)return;
        set(circle);
        setPlaytimeSlot(document.getElementById("desk-playtime"));
        if(circle.signedIn)hide(circle.hidden);
        else {
          setInvites([]);
          try { hide(JSON.parse(localStorage.getItem("pb-picks")||"[]")); } catch { hide([]); }
        }
      } catch {
        if(current)say("Friends are unavailable. Refresh to reconnect.");
      } finally {loading=false}
    }
    void load();
    if(online)void request(url+"&hosting=1").then(d=>{if(current)setOffers(d.offers)}).catch(()=>{});
    let polling=false;
    async function poll(){
      if(!online || document.hidden || polling)return;
      polling=true;
      const groups=request("/api/parties/open?limit=6&"+params).catch(()=>null).then(p=>{
        if(current)setParties(p?.parties?.filter((party:PublicPartyPayload)=>!party.hasPassword && party.memberCount<party.maxSize)||[]);
      });
      const rooms=(directory ? request("/api/v1/discovery/rooms?"+params).catch(()=>null) :
        request("/api/games/"+slug+"/servers").then(({servers})=>({items:(servers||[]).filter((row:GameServer)=>
          row.host&&row.port>0&&!row.protected&&row.acceptingPlayers!==false&&row.gameType!=="steam-concurrent"&&
          (!row.maxPlayers||Number(row.players)<row.maxPlayers)&&(!edition||row.editionSlug===edition))
          .sort((a:GameServer,b:GameServer)=>Number(b.players)-Number(a.players)).map((row:GameServer)=>({
            id:row.id,game:slug,edition:row.editionSlug,title:row.name,map:row.map,occupied:row.players,capacity:row.maxPlayers,expiresAt:new Date(Date.now()+60000).toISOString()
          }))})).catch(()=>null)).then(r=>{
        if(current)setRooms((r?.items||[]).filter((x:RoomCard)=>x.game===slug && (!edition||x.edition===edition) && (x.capacity==null||x.occupied==null||x.occupied<x.capacity) && Date.parse(x.expiresAt)>Date.now()+30000));
      });
      await Promise.allSettled([groups,rooms]);
      polling=false;
      if(current)setChecked(true);
    }
    let lastRefresh=Date.now();
    function refresh(){
      // Returning to a tab can fire both focus and visibilitychange.
      if(document.hidden || Date.now()-lastRefresh<1500)return;
      lastRefresh=Date.now();
      void poll();
      void load();
    }
    void poll();
    const timer=setInterval(poll,30000);
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("focus",refresh);
    return ()=>{current=false;clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[url,slug,edition,online,params,directory]);

  // Resolving the session should only start the private invitation poll.
  // The profile, server list, party list and hosting offers are already loaded.
  useEffect(()=>{
    if(!online||!data?.signedIn)return;
    let current=true, fetching=false;
    async function refreshInvites(){
      if(document.hidden||fetching)return;
      fetching=true;
      try {
        const response=await request("/api/play-invites");
        if(current)setInvites((response.invites||[]).filter(
          (inv:{status:string;direction:string;gameSlug:string;editionSlug?:string})=>
            inv.status==="pending" && inv.direction==="incoming" && inv.gameSlug===slug &&
            (!edition||inv.editionSlug===edition)
        ));
      } catch { /* Keep the last successful list until the next refresh. */ }
      finally {fetching=false}
    }
    void refreshInvites();
    const timer=setInterval(refreshInvites,30000);
    document.addEventListener("visibilitychange",refreshInvites);
    window.addEventListener("focus",refreshInvites);
    return ()=>{
      current=false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange",refreshInvites);
      window.removeEventListener("focus",refreshInvites);
    };
  },[online,slug,edition,data?.signedIn]);

  async function act(job:()=>Promise<string>){
    if(busy)return;
    working(true);say("");
    try{say(await job())}catch(e){say(e instanceof Error?e.message:"Try again later.")}finally{working(false)}
  }
  function preference(value:object){
    void act(async()=>{await request(url,value,"PATCH");set(await request(url));return "Preferences saved.";});
  }
  function locate(){
    if(!navigator.geolocation){say("Location is unavailable in this browser.");return;}
    navigator.geolocation.getCurrentPosition(p=>preference({area:{lat:Math.round(p.coords.latitude),lon:Math.round(p.coords.longitude)}}),
      ()=>say("Location unavailable. Recruits is still off."),{timeout:10000});
  }
  function dismiss(key:string){
    const next=key?[...hidden,key]:[];
    hide(next);
    if(data?.signedIn)void request(url,key?{hide:key}:{reset:true},"PATCH").catch(()=>{hide(hidden);say("Couldn't save this preference.");});
    else {try{localStorage.setItem("pb-picks",JSON.stringify(next))}catch{}}
  }

  function party(id:string){
    void act(async()=>{
      if(activeParty){
        if(activeParty.gameSlug!==slug || (edition && activeParty.editionSlug!==edition))return "Your party is playing something else. Open it to switch games.";
        const {results}=await usePartyStore.getState().inviteFriends(activeParty.id,[id]);
        if(!results.some(r=>r.status===201||r.status===200))return "Couldn’t send this invite. Check pending invitations in your party.";
      }else await request("/api/play-invites",{recipientId:id,gameSlug:slug,editionSlug:edition,partyRequest:true});
      return "Party invitation sent.";
    });
  }
  function schedule(id:string,time:string){
    void act(async()=>{
      const start=new Date(time);
      if(!Number.isFinite(+start)||+start<=Date.now())return "Choose a future time.";
      const key=id+time;
      let eventId=planned[key];
      if(!eventId){
        const result=await request("/api/events",{title:name+" with friends",plannedParty:true,gameSlug:slug,editionSlug:edition,eventType:"party",visibility:"unlisted",hostType:"community",startsAt:start.toISOString(),endsAt:new Date(+start+7200000).toISOString(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone});
        eventId=result.event.id;plan({...planned,[key]:eventId});
      }
      await request("/api/friends/message",{friendId:id,eventId,message:"Join me for "+name+". Open the party to see the time and RSVP."});
      return "Party scheduled and invitation sent.";
    });
  }
  const available=data?.roster.filter(f=>friends||f.plays)||[];
  const plans=offers.filter(o=>!hidden.includes("plan:"+o.plan));
  const chosen=plans.some(o=>o.key===profile)?profile:plans[0]?.key;
  const picks=selectPicks((data?.pool||[]).filter(g=>platform!=="compatible"||isGameCompatible(g,device.type)),mode,hidden);
  const show=picks.length>0||!!hidden.length;
  const installed = playtimeSlot?.dataset.edition;
  const time = data?.myPlaytime?.find(t=>t.edition === (isBaseEditionSlug(installed) ? "official" : installed));
  const roomCount = rooms.filter(r => r.capacity != null && r.occupied != null && r.occupied > 0 && r.occupied < r.capacity).length;
  const hosting = <>
      {!!plans.length&&<details className="pb-host desk-host">
        <summary><Server size={17} />Host a Server</summary><p>A dedicated server keeps your game online for friends, even when you leave.</p>
        {new Set(plans.map(p=>p.key)).size>1&&<select value={chosen} onChange={e=>select(e.target.value)} aria-label="Server edition">
          {Array.from(new Map(plans.map(p=>[p.key,p.name]))).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select>}
        <div className="pb-plans">{plans.filter(o=>o.key===chosen).map(o=>{
          const [brand,line,shape]=products[o.plan];
          return <article key={o.plan} className={"pb-"+o.plan}>
            <button onClick={()=>dismiss("plan:"+o.plan)} aria-label={"Hide "+brand}><X/></button>
            <svg viewBox="0 0 32 26" aria-hidden><path fill="currentColor" d={shape}/></svg>
            <h3>PlayBound <b>{brand}</b></h3><p>{line}</p><small>{o.support}{o.pilot?" · Private pilot":""}</small>
            <Link href={"/hosting/servers?games="+encodeURIComponent(o.key)+"#"+o.plan}>Plan with {brand}</Link>
          </article>;
        })}</div>
      </details>}
  </>;
  return <>
    {playtimeSlot && time && createPortal(time.label, playtimeSlot)}
    {online&&<section id="lobby" className="game-panel pb-circle scroll-mt-28">
      <div className="game-panel-head"><Gamepad2/><h2>Lobby</h2>{activeParty?<PartyLink href={hub}>Open party</PartyLink>:<Link href={hub}>Play Online</Link>}</div>
      <div className="desk-lobby-summary">
        {children}
        {roomCount > 0 && <small>{roomCount} active with room</small>}
      </div>
      {!activeParty&&invites.map(i=><Link key={i.id} className="game-tool" href={i.partyId?"/party/"+i.partyId:"/friends"}>View invitation from {i.senderUsername}</Link>)}
      {activeParty?<PartyLink href={hub} className="game-tool game-tool-main">Return to {activeParty.name||"your party"}</PartyLink>:<>
        {parties.slice(0,3).map(p=><div className="pb-row" key={p.id}><Users/><div><b>{p.name||p.leaderUsername+"’s party"}</b><small>Open party · {p.memberCount} / {p.maxSize}</small></div><Link className="game-tool game-tool-main" href={"/party/"+p.id}>Join</Link></div>)}
        {rooms.slice(0,Math.max(0,3-parties.length)).map(r=><div className="pb-row" key={r.id}><Server/><div><b>{r.title}</b><small>{r.map||"Server"} · {r.occupied??"?"} / {r.capacity??"?"} players</small></div><Link className="game-tool" href={hub+"&roomName="+encodeURIComponent(r.title)+(r.edition&&!edition?"&edition="+encodeURIComponent(r.edition):"")}>Join</Link></div>)}
        {!parties.length&&!rooms.length&&<p>{checked?"No open groups listed here yet.":"Checking open groups…"}</p>}
        {canParty&&<PartyLink className="game-tool game-tool-main desk-lobby-party" href={"/friends?"+params}>Start Party</PartyLink>}
      </>}
      {hosting}
    </section>}
    {!online && hosting}
    {data?.signedIn&&<section className="game-panel pb-circle" id="game-friends">
      <div className="game-panel-head"><Users/><h2>Friends</h2><button onClick={()=>expand(!friends)}>{friends?"This game":"All friends"}</button></div>
      {!available.length&&<p>{friends?"Add a friend to get started.":"No shared activity for this game yet."} <Link href="/friends">Find friends</Link></p>}
      <div className="pb-roster">{available.map(f=><details key={f.id}>
        <summary><Portrait person={f}/><span><b>{f.username}</b><small className={f.online?"pb-live":""}>{f.active?"Playing now":f.online?"Online":"Offline"}{!f.active&&f.plays?" · Plays this too":""}</small></span></summary>
        {f.times.map(t=><div key={t.edition} className="pb-time"><span>{t.edition==="official"?"Base game":t.edition.replaceAll("-"," ")}</span><b>{t.minutes>=60?(t.minutes/60).toFixed(1)+" h":t.minutes+" min"}</b></div>)}
        {f.invite&&<div className="pb-actions">
          {canParty&&<button disabled={busy} onClick={()=>party(f.id)}>Party</button>}
          <button onClick={()=>setRecommend({target:here,title:name,friend:f.id})}>Recommend</button>
          {canParty&&<details><summary>Schedule a party</summary>
            <form onSubmit={ev=>{ev.preventDefault();schedule(f.id,String(new FormData(ev.currentTarget).get("time")))}}>
              <input type="datetime-local" aria-label="Party time in your time zone" required name="time"/><button disabled={busy}>Schedule &amp; invite</button>
            </form>
          </details>}
        </div>}
      </details>)}</div>
      {canParty&&<details id="recruits" className="pb-notes">
        <summary>Recruits</summary>
        <p>Players within roughly 500 miles who share your genres and are looking for a party. We only save a rounded area. To appear, enable game discovery in Friends and mark yourself available.</p>
        {data.near.map(f=><div key={f.id} className="pb-row"><Portrait person={f}/><div><b>{f.username}</b><small>{f.match.join(" · ")}</small></div>
          <button disabled={busy} onClick={()=>act(async()=>{await request("/api/friends/request",{targetUserId:f.id});set({...data,near:data.near.filter(u=>u.id!==f.id)});return "Friend request sent."})}>Friend</button>
          <button disabled={busy} onClick={()=>party(f.id)}>Party</button></div>)}
        {data.area&&!data.near.length&&<p>No nearby matches right now.</p>}
        <button disabled={busy} onClick={()=>data.area?preference({area:null}):locate()}>{data.area?"Turn off and erase area":"Use my approximate location"}</button>
      </details>}
      <label className="pb-switch"><input type="checkbox" disabled={busy} checked={data.playtime} onChange={()=>preference({playtime:!data.playtime})}/> Share my game and edition hours with friends</label>
      {Object.entries(planned).map(([k,v])=><Link key={k} href={"/events/"+v}>View scheduled party</Link>)}
    </section>}
    {!data?.signedIn&&data&&online&&<Link className="game-tool" href={"/login?callbackUrl="+encodeURIComponent(here)}>Sign in to invite friends</Link>}
    {notice&&<p className="pb-notice" role="status">{notice}<button aria-label="Dismiss" onClick={()=>say("")}><X/></button></p>}
    {recommend&&<dialog className="pb-dialog" ref={el=>{if(el&&!el.open)el.showModal()}} onClose={()=>setRecommend(undefined)}>
      <h2>Recommend {recommend.title}</h2>
      <form onSubmit={e=>{
        e.preventDefault();const values=new FormData(e.currentTarget);
        void act(async()=>{await request("/api/friends/message",{friendId:values.get("to"),message:recommend.title+" · "+values.get("note"),recommendation:recommend.target});setRecommend(undefined);return "Recommendation sent."});
      }}>
        <select defaultValue={recommend.friend} name="to" aria-label="Send to" required>{data?.roster.filter(f=>f.invite).map(f=><option value={f.id} key={f.id}>{f.username}</option>)}</select>
        <input name="note" maxLength={280} aria-label="Personal note" defaultValue="I think you’d like this one."/>
        <button disabled={busy}>Send recommendation</button><button type="button" onClick={()=>setRecommend(undefined)}>Cancel</button>
        {notice&&<p role="alert">{notice}</p>}
      </form>
    </dialog>}
    {panel&&createPortal(<>
      {show&&<section className="game-panel pb-recommendations">
        <div className="game-panel-head"><h2>More Like This</h2>
          {data?.signedIn&&<select aria-label="Prioritize recommendations" value={mode} onChange={e=>sort(e.target.value as typeof mode)}><option value="similar">Discover</option><option value="friends">Play together</option><option value="library">Library first</option></select>}
          {!!hidden.length&&<button onClick={()=>dismiss("")}>Reset hidden suggestions</button>}
        </div>
        {!!picks.length&&<CatalogShelf label="recommendations">{picks.map(g=><article key={path(g)}>
          <Link href={path(g)}>{g.cover&&<Image src={g.cover} width={360} height={202} alt={g.title+" cover art"} unoptimized/>}<b>{g.title}</b></Link>
          <p>{g.reason}{g.friends?" · "+g.friends+" friends":""}</p>
          <div className="pb-actions">{data?.roster.some(f=>f.invite)&&<button onClick={()=>setRecommend({target:path(g),title:g.title})}>Recommend</button>}<button onClick={()=>dismiss(g.slug+(g.edition?":"+g.edition:""))}>Hide</button></div>
        </article>)}</CatalogShelf>}
      </section>}
    </>,panel)}
  </>;
}
