"use client";
import {useRouter,useSearchParams} from "next/navigation";
import Link from "next/link";
import { CatalogShelf } from "@/components/catalog/CatalogShelf";
import {InvitePlayers} from "./CampaignInvite";
import { CampaignArt, CampaignFilterBar, SavedCampaigns, readFilters, writeFilters } from "./CampaignBrowse";
import type { CampaignCatalog } from "@/lib/events/campaignShelf.server";
import { previewCards, visibleCampaigns, isTrial, campaignPart, campaignProgress, crewSetup, campaignWait, countParts, missionNames, planWithGroup, type MissionCard } from "../../../public/library-owned/campaignSamples.mjs";
import { accessBadge, campaignAccess, campaignClip, campaignClosed, campaignReady, campaignSections, filterCampaigns, filtersActive, hoverClips, noFilters, sectionPreview, spotlightCampaigns, type CampaignFilters } from "../../../public/library-owned/campaignBrowse.mjs";
import {launcherScheme} from "@/lib/preview";
import {useEffect,useRef,useState} from "react";

type List={enabled:boolean;testing?:boolean;solo?:string[];signIn?:boolean;routes?:string[];trials?:string[];startable?:string[];valorant?:boolean;items?:{id:string;name:string;total:number;next:number;game:string}[]};
type Progress={solo?:boolean;offerHighlights?:boolean;needsName?:boolean;online?:boolean;seatCode?:string;roomAddress?:string;next:number;starting:boolean;ready:boolean;needsProfile:boolean;available:boolean;scheduled:boolean;message?:string;arrived:string[];complete:boolean;
  route?:string;fullCrew?:boolean;sittingOut?:boolean;waiting?:string[];canInvite?:boolean;people?:number};
async function send(body:object) {
  const res=await fetch("/api/campaigns",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok)throw Object.assign(Error(data.error||"Campaign service unavailable."),{status:res.status});
  return data;
}

function usePartyStart() {
  const router=useRouter();
  const [pending,wait]=useState(false);
  const [notice,message]=useState("");
  async function start(card:typeof previewCards[number],region?:string){
    const plan=await planWithGroup(card);
    if(!plan)return;
    wait(true);
    message("");
    try{
      const data=await send({action:"create",game:card.slug,...(card.collection?{route:card.key}:{}),...plan,...(card.slug==="valorant"?{region}:{})});
      router.push("/events/"+data.id);
    }catch(e){message((e as Error).message);wait(false);}
  }
  return {start,pending,wait,notice,message};
}

export function CampaignDesk({showControls=true,compact=false,catalog}:{showControls?:boolean;compact?:boolean;catalog?:CampaignCatalog}){
  const router=useRouter();
  const query=useSearchParams();
  const [filters,setFilters]=useState<CampaignFilters>(()=>readFilters(query));
  const [opened,open]=useState<string[]>([]);
  const [picked,pick]=useState("");
  const root=useRef<HTMLElement>(null);
  const [list,setList]=useState<List>();
  const {start,pending,wait,notice,message}=usePartyStart();
  const [region,setRegion]=useState("na");
  useEffect(()=>{
    if (!showControls) return;
    const controller=new AbortController();
    void fetch("/api/campaigns",{signal:controller.signal}).then(async r=>{
      if(r.ok) setList(await r.json());
    }).catch(()=>{});
    return ()=>controller.abort();
  },[showControls]);
  useEffect(()=>root.current?hoverClips(root.current):undefined,[]);
  async function find(game:string){
    wait(true);
    try{
      const {partyId}=await send({action:"room",game});
      router.push("/party/"+partyId);
    }catch(e){message((e as Error).message);wait(false);}
  }
  const shelf=catalog?.shelf;
  // Free mode promises that nothing sold separately appears, here included.
  const available=visibleCampaigns(list?.testing);
  const cards=catalog?available.filter(card=>catalog.visible.includes(card.slug)):available;
  const active=!compact&&filtersActive(filters);
  const found=compact?cards:filterCampaigns(filters,shelf,list,cards);
  const sections=campaignSections(found,shelf,list);
  const picks=spotlightCampaigns(shelf,list,cards);
  const lead=picks.find(card=>card.key===picked)??picks[0];
  function change(next:Partial<CampaignFilters>){
    const value={...filters,...next};
    setFilters(value);
    writeFilters(value);
  }
  const actions=(m:MissionCard)=><>
    {list?.trials?.includes(m.key)&&<Link href={"/events/campaigns/"+m.key} className="pb-camp-go">Playtest with your party</Link>}
    {!m.previewOnly&&list?.solo?.includes(m.slug)&&<PlayFirst card={m} guest={!!list.signIn}/>}
    {campaignReady(m,list)&&list?.enabled&&(m.collection||list.startable?.includes(m.slug))&&<button type="button" className="pb-camp-go" disabled={pending} onClick={()=>void start(m,region)}>Start with your party</button>}
    {!m.previewOnly&&list?.enabled&&list.startable?.includes(m.slug)&&m.slug!=="valorant"&&<button type="button" disabled={pending} onClick={()=>void find(m.slug)}>{campaignWait(m.slug).status.includes("opponent")?"Find an Opponent":"Find a Teammate"}</button>}
  </>;
  const card=(m:MissionCard)=><article key={m.key} className="pb-camp-card" data-collection={m.collection} data-operation={m.key} data-clip={campaignClip(m)}>
    <div className="pb-camp-art"><CampaignArt card={m}/>
      <span className="pb-camp-badge" data-access={campaignAccess(m,shelf)}>{accessBadge(m,shelf)}</span>
      {isTrial(m)?<span className="pb-camp-badge" data-closed>Testing</span>:campaignClosed(m,list)&&<span className="pb-camp-badge" data-closed>Preview only</span>}
    </div>
    <div className="pb-camp-body">
      <Link className="pb-camp-game" href={"/games/"+m.slug}>{m.game}</Link>
      <h3>{m.title}</h3>
      <strong>{countParts(m.slug,m.chapters)} · {m.label}</strong>
      <p>{m.story}</p>
      {m.slug==="valorant"&&list?.valorant&&<div className="pb-camp-riot"><Link href="/events/riot">Link Riot account</Link>
        <label>Region <select aria-label="VALORANT region" value={region} onChange={e=>setRegion(e.target.value)}>
          {["na","eu","ap","kr","br","latam"].map(v=><option key={v} value={v}>{v.toUpperCase()}</option>)}</select></label></div>}
      <div className="pb-camp-actions">{actions(m)}
        {!list?.trials?.includes(m.key)&&<Link className="pb-camp-open" href={"/events/campaigns/"+m.key} aria-label={"View campaign: "+m.title}>View campaign</Link>}</div>
    </div>
  </article>;
  return <section ref={root} className="pb-campaign-desk pb-campaign-catalog" aria-label="Campaigns">
    {!!list?.items?.length&&!active&&<SavedCampaigns items={list.items}/>}
    {lead&&!active&&<div className="pb-camp-spotlight" data-spotlight={lead.key}>
      <div className="pb-camp-art" key={lead.key}><CampaignArt card={lead} eager/></div>
      <div className="pb-camp-lead" aria-live="polite">
        <span className="pb-camp-badge" data-access={campaignAccess(lead,shelf)}>{accessBadge(lead,shelf)}</span>
        <p className="pb-camp-game">{lead.game}</p>
        <h2>{lead.title}</h2>
        <strong>{countParts(lead.slug,lead.chapters)} · {lead.label}</strong>
        <p>{lead.story}</p>
        <ol aria-label={campaignPart(lead.slug).title+" list for "+lead.title}>{missionNames(lead).map(name=><li key={name}>{name}</li>)}</ol>
        <div className="pb-camp-actions">{actions(lead)}
          <Link className="pb-camp-open" href={"/events/campaigns/"+lead.key} aria-label={"See the "+campaignPart(lead.slug).many+": "+lead.title}>See the {campaignPart(lead.slug).many}</Link></div>
      </div>
      {picks.length>1&&<CatalogShelf trackClassName="pb-camp-picks" label="featured campaigns" groupLabel="More campaigns to look at">
        {picks.map(m=><button type="button" key={m.key} data-operation-art={m.key} aria-pressed={m===lead} onClick={()=>pick(m.key)}>
          <span className="pb-camp-art"><CampaignArt card={m}/></span><span>{m.title}<small>{m.game}</small></span></button>)}
      </CatalogShelf>}
    </div>}
    {!compact&&<CampaignFilterBar filters={filters} change={change} shelf={shelf} rooms={list} cards={cards} covers={catalog?.covers} found={found.length}/>}
    {!compact&&!active&&catalog&&!catalog.signedIn&&<p className="pb-camp-signin"><Link href="/login?callbackUrl=%2Fevents%3Ffilter%3Dcampaign">Sign in</Link> to see campaigns for the games you already have first.</p>}
    {!found.length&&<p className="pb-camp-empty">No campaigns match all of that. <button type="button" onClick={()=>change(noFilters)}>Clear filters</button></p>}
    {compact?<Link className="pb-camp-more" href="/events?filter=campaign">{"See all "+cards.length+" campaigns"}</Link>
      :sections.map(section=>{
        const all=active||opened.includes(section.key)||section.cards.length<=sectionPreview+1;
        return <section key={section.key} className="pb-camp-section" data-access={section.key} aria-labelledby={"campaigns-"+section.key}>
          <header><h2 id={"campaigns-"+section.key}>{section.title} <span>{section.cards.length}</span></h2><p>{section.hint}</p></header>
          <div className="pb-camp-grid" data-few={section.cards.length<3||undefined}>{(all?section.cards:section.cards.slice(0,sectionPreview)).map(card)}</div>
          {!all&&<button type="button" className="pb-camp-more" onClick={()=>open([...opened,section.key])}>Show all {section.cards.length}</button>}
        </section>;
      })}
    {!compact&&<p className="pb-camp-note">{campaignProgress()} {list?.enabled?"Lead a party in the matching game to start a campaign.":
      list?.signIn?<><Link className="underline" href="/login?callbackUrl=%2Fevents%3Ffilter%3Dcampaign">Sign in</Link> to start a campaign with friends, or open one to see what happens in it.</>:
      "Open a campaign to see what happens in it."+(list?" Live rooms are currently unavailable.":"")}</p>}
    {notice&&<p role="status" className="pb-camp-notice">{notice}</p>}
  </section>;
}
/** Mission 1 needs nobody else. A saved solo run opens where it stopped. */
export function PlayFirst({card,guest}:{card:{key:string;slug:string};guest:boolean}){
  const router=useRouter();
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const label="Play "+campaignPart(card.slug).title+" 1";
  if(guest)return <Link className="new-button primary" href={"/login?callbackUrl="+encodeURIComponent("/events/campaigns/"+card.key)}>{label}</Link>;
  return <><button type="button" className="new-button primary" disabled={busy} onClick={()=>{
    wait(true);fail("");
    void send({action:"solo",game:card.slug}).then(data=>router.push("/events/"+data.id))
      .catch(e=>{fail((e as Error).message);wait(false);});
  }}>{busy?"Opening…":label}</button>{error&&<small role="alert">{error}</small>}</>;
}
function StartCrew({card}:{card:typeof previewCards[number]}){
  const {start,pending,notice}=usePartyStart();
  return <div className="pb-mission-actions p-4 sm:px-6">
    <button className="new-button primary" type="button" disabled={pending} onClick={()=>void start(card)}>Start with your party</button>
    {notice&&<small role="alert">{notice}</small>}
  </div>;
}

/** The same button on a campaign's own page, once the rooms are known to be open. */
export function PlayFirstWhenOpen({card,heading}:{card:{key:string;slug:string};heading?:string}){
  const [list,setList]=useState<List>();
  useEffect(()=>{
    const controller=new AbortController();
    void fetch("/api/campaigns",{signal:controller.signal}).then(async r=>{if(r.ok)setList(await r.json());}).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  const route=previewCards.find(row=>row.collection&&row.key===card.key);
  if(route){
    if(list?.signIn)return <Link className="new-button primary" href={"/login?callbackUrl="+encodeURIComponent("/events/campaigns/"+card.key)}>Sign in to check availability</Link>;
    return list?.enabled&&list.routes?.includes(route.key)?<StartCrew card={route}/>:null;
  }
  if(!list?.solo?.includes(card.slug))return null;
  const play=<div className={"pb-mission-actions"+(heading?"":" p-4 sm:px-6")}><PlayFirst card={card} guest={!!list.signIn}/>
    <small>Free, on your own, on a computer. Your progress is saved after each {campaignPart(card.slug).one}.</small></div>;
  return heading?<section className="game-panel"><h2>{heading}</h2>{play}</section>:play;
}
export function MissionReady({id,gameSlug,next,onAdvance,invites=true}:{id:string;gameSlug:string;next:number;onAdvance:()=>void;invites?:boolean}){
  const [progress,update]=useState<Progress>();
  const [factoryName,setFactoryName]=useState("");
  const [profile,choose]=useState("");
  const [highlights,allow]=useState(false);
  const [notice,message]=useState("");
  const [busy,wait]=useState(false);
  const version=useRef(0);
  const people=useRef<number>(undefined);
  const [reconnecting,reconnect]=useState(false);
  useEffect(()=>{
    let stopped=false;
    let timer:ReturnType<typeof setTimeout>;
    let pending=false;
    async function poll(){
      if(stopped||document.hidden||pending)return;
      pending=true;
      const previous=version.current;
      clearTimeout(timer);
      try{
        const data:Progress=await send({id,action:"progress"});
        if(stopped||previous!==version.current)return;
        reconnect(false);
        update(data);
        const joined=people.current!==undefined&&data.people!==people.current;
        people.current=data.people;
        if(data.next!==next||joined)onAdvance();
        else if(data.complete)stopped=true;
      }catch(error){
        // Public readers and disabled campaigns have no controls to poll.
        if([401,403,404].includes((error as {status:number}).status)){
          stopped=true;
          update(undefined);
        }else if(!stopped)reconnect(true);
      }finally{
        pending=false;
        if(!stopped&&!document.hidden)timer=setTimeout(()=>void poll(),15000);
      }
    }
    void poll();
    document.addEventListener("visibilitychange",poll);
    return ()=>{stopped=true;clearTimeout(timer);document.removeEventListener("visibilitychange",poll);};
  },[id,next,onAdvance]);
  if(!progress||progress.complete||progress.scheduled)return null;
  async function ready(go=false){
    wait(true);
    version.current++;
    try{update(await send({id,action:"ready",...(go?{go}:{}),...(progress?.offerHighlights?{highlights}:{}),...(progress?.needsName?{factoryName:factoryName.trim()}:{}),...(profile?{profile:Number(profile)}:{})}));message("");reconnect(false);}
    catch(e){message((e as Error).message);}
    finally{version.current++;wait(false);}
  }
  const part=campaignPart(gameSlug).one;
  const needed=campaignWait(gameSlug);
  const setup=crewSetup(progress.route,progress.next);
  return <div className="pb-mission-actions">
    {setup&&<p>{setup.text}</p>}
    {progress.seatCode&&<p>{progress.roomAddress&&<>In Mindustry, use Join Game → Add Server with <code>{progress.roomAddress}</code>. </>}Enter <code>/pb {progress.seatCode}</code> in chat to claim your seat.</p>}
    {progress.online&&<Link href="/events/riot">Manage Riot link</Link>}
    {progress.online&&progress.available?<strong>Play your custom game in VALORANT</strong>:progress.available?<a className="new-button primary" href={`${launcherScheme}://campaign/${id}`}>Open {part} in launcher</a>:
      progress.sittingOut?<strong>Your group is playing this {part}. You’re in the next one.</strong>:
      progress.starting?<strong>Starting the {part} server…</strong>:
      progress.ready?<><strong>{progress.solo?"Getting your room ready…":progress.waiting?"Waiting for "+progress.waiting.join(", "):needed.status}</strong>
        {!progress.fullCrew&&!!progress.waiting?.length&&<button type="button" disabled={busy} onClick={()=>void ready(true)}>{progress.arrived.length>1?"Start with the "+progress.arrived.length+" ready":"Start without them"}</button>}</>:<>
      {progress.needsName&&<label>Factorio username<input autoComplete="off" maxLength={32} value={factoryName} onChange={e=>setFactoryName(e.target.value)}/></label>}
      {progress.needsProfile&&<label>OpenRA profile number<input inputMode="numeric" value={profile} onChange={e=>choose(e.target.value.replace(/\D/g,"").slice(0,10))}/></label>}
      {progress.offerHighlights&&<label className="pb-recap-consent"><input type="checkbox" checked={highlights}
        onChange={e=>allow(e.target.checked)}/>Make an automatic recap. If you both agree, it appears privately in My profile for 30 days. Includes names and gameplay, no voice or chat. Public sharing needs separate approval.</label>}
      <button className="new-button primary" type="button" disabled={busy||(progress.needsName&&!factoryName.trim())||(progress.needsProfile&&!profile)} onClick={()=>void ready()}>{progress.solo?"Start "+part:"Ready up"}</button></>}
    {invites&&progress.canInvite&&<InvitePlayers id={id} part={part}/>}
    <small role="status">{notice||(reconnecting?"Reconnecting…":progress.message)||(progress.arrived.length?progress.arrived.join(", ")+" ready":progress.solo?"Start when you’re at your computer. The launcher opens the game for you.":needed.hint)}</small>
  </div>;
}
