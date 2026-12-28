"use client";
import {groupPicker} from "../../../public/library-owned/groupPicker.mjs";
import "../../../public/library-owned/groupPicker.css";
import { assertPartyChoice, planKey, partyPlanner, partyHighlight, type NextParty } from "../../../public/library-owned/partyChoice.mjs";
import { usePartyStore } from "@/stores/partyStore";
import { PartyLink } from "@/components/friends/PartyWorkspace";
import {MultiPassBadge} from "@/components/MultiPassBadge";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { availableAt, type Availability } from "@/lib/friends/availability";
import { type FriendActivity } from "@/lib/friends/friendActivity";
import { acceptsGame, nextPlayTime, defaultPlayPreferences, type MatchGame, type PlayPreferences } from "@/lib/friends/playPreferences";
import { PlayTogetherPanel } from "./PlayTogetherPanel";

type Friend = FriendActivity & { id: string; username: string; online: boolean; availability: Availability; preferences?: PlayPreferences; recentGames?: string[]; sharedGames: {slug: string; title?: string; editionSlug?: string}[] };
type Snapshot = { partyPlansEnabled?:boolean;nextParty?:NextParty|null; groupGamesEnabled?: boolean; recentGames?: string[]; availability: Availability; preferences?: PlayPreferences; friends: Friend[]; matchCandidates?: Friend[] };
async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Could not complete the request.");
  return data;
}
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const step = 15 * 60000;

export function HomePlayTogether({ games, viewerId }: { games: MatchGame[]; viewerId?:string }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const activeParty = usePartyStore(s=>s.activeParty);
  const mine = activeParty?.members.some(m=>m.userId===viewerId) && activeParty.status!=="ended" ? activeParty : null;
  const partyId = mine?.id;
  const [now, setNow] = useState(0);
  const router = useRouter();
  const [scheduler] = useState(() => partyPlanner(
    data => request("/api/events","POST",data), data => request("/api/friends/message","POST",data),
  ));
  const [when, setWhen] = useState(0);
  const group = useRef<ReturnType<typeof groupPicker> | null>(null);
  const groupSlot=useRef<HTMLDivElement>(null);
  const roster=JSON.stringify((snapshot?.groupGamesEnabled ? snapshot.friends : []).map(({id,username})=>({id,username})));
  useEffect(()=>{
    const slot=groupSlot.current;
    if (!slot || roster==="[]") return;
    const picker=groupPicker(JSON.parse(roster),{
      planner:scheduler, openPlan:id=>router.push("/events/"+id),
      find:friends=>request("/api/friends/group-games","POST",{friends}),
      async party(game) {
        const list=await request("/api/parties?discoverable=0");
        const party=list.myParties[0] || (await request("/api/parties","POST",{
          gameSlug:game.slug,editionSlug:game.editionSlug,visibility:"friends",
        })).party;
        void usePartyStore.getState().fetchParties();
        return party;
      },
      invite:(party,friendIds)=>request("/api/parties/"+party.id+"/invite","POST",{friendIds,selection:party.selection}),
    });
    group.current=picker;
    slot.append(picker);
    return ()=>{group.current=null;picker.remove();};
  },[roster,router,scheduler]);
  useEffect(()=>{
    const free=(snapshot?.friends || []).filter(f=>when && availableAt(f.availability,when)).map(f=>f.id);
    group.current?.setTime(when,free);
  },[snapshot,when,roster,router]);
  const planner = useRef<HTMLDialogElement>(null);
  const [planningAt, setPlanningAt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const [edit, setEdit] = useState(false);
  const [prefs, setPrefs] = useState(defaultPlayPreferences);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const writeVersion = useRef(0);
  const [plans, setPlans] = useState<Record<string,string>>({});
  const [sent, setSent] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    let lastAttempt = 0;
    let pending = false;
    let initialized = false;
    async function refreshFriends() {
      if (document.hidden || pending || Date.now() - lastAttempt < 120000) return;
      lastAttempt = Date.now();
      pending = true;
      const version = writeVersion.current;
      try {
        const data = await request("/api/friends/availability");
        if (!active || version !== writeVersion.current || version % 2) return;
        setNow(Date.now());
        setSnapshot(data);
        if (!initialized) {
          initialized = true;
          const reply = new URLSearchParams(location.search).get("friend");
          if (reply && [...data.friends, ...(data.matchCandidates || [])].some((f: Friend) => f.id === reply)) setSelected(reply);
        }
      } catch (error) {
        if (active && !initialized) setNotice(error instanceof Error ? error.message : "Could not load friends.");
      } finally {
        pending = false;
      }
    }
    void refreshFriends();
    void usePartyStore.getState().fetchParties();
    document.addEventListener("visibilitychange", refreshFriends);
    const tick = setInterval(() => { void refreshFriends(); const t = Date.now(); setNow(t); setWhen(old => old < t ? 0 : old); }, 30000);
    return () => { active = false; clearInterval(tick); document.removeEventListener("visibilitychange", refreshFriends); };
  }, []);
  async function run(work: () => Promise<string>) {
    if (busy) return;
    writeVersion.current++; setBusy(true); setNotice("");
    try { setNotice(await work()); } catch(e) { setNotice(e instanceof Error ? e.message : "Please try again."); }
    finally { writeVersion.current++; setBusy(false); }
  }
  // Phones already fold the whole panel, so opening it there shows friends right away.
  useEffect(() => {
    if (details.current && matchMedia("(max-width:800px)").matches) details.current.open = true;
  }, []);
  useEffect(() => {
    if (edit && !dialog.current?.open) dialog.current?.showModal();
    if (!edit && dialog.current?.open) dialog.current.close();
  }, [edit]);
  const online = snapshot?.friends.filter(f=>f.online) || [];
  const slots = now ? Array.from({length:24}, (_, i) => (Math.floor(now / step) + 1 + i) * step) : [];
  const activePrefs = snapshot?.preferences || defaultPlayPreferences;
  const matches = (snapshot?.matchCandidates || []).flatMap(friend => {
    const p = friend.preferences || defaultPlayPreferences;
    const shared = new Set(friend.sharedGames.map(g => g.slug));
    const external = friend.sharedGames.filter(g => g.slug.startsWith("custom-") && g.title).map(g => ({slug:g.slug,title:g.title!,genres:[],free:false}));
    const acceptable = [...games, ...external].filter(g => acceptsGame(activePrefs, g) && acceptsGame(p, g));
    const game = acceptable.find(g => shared.has(g.slug)) || acceptable.find(g => g.free && activePrefs.downloads && p.downloads);
    if (!game) return [];
    const at = nextPlayTime(friend.availability, when || now, now + 6 * 3600000);
    return at ? [{ friend, game, at, installed:shared.has(game.slug) }] : [];
  }).sort((a,b) => a.at-b.at || Number(b.installed)-Number(a.installed) || a.friend.username.localeCompare(b.friend.username));
  const target = [...(snapshot?.friends || []), ...(snapshot?.matchCandidates || [])].find(f => f.id === selected);
  const chosen = matches.find(m => m.friend.id === selected);
  async function plan(at: number, gameSlug?: string, title?: string, editionSlug?: string, imported?: string) {
    const key = planKey(at,gameSlug,editionSlug,imported);
    const draft = await scheduler.plan(at,{gameSlug,title,editionSlug,imported});
    setPlans(old => ({...old,[key]:draft.id}));
    return draft;
  }
  const sentKey=(id:string,at:number,game?:string)=>id+":"+planKey(at>now?at:0,game,
    (snapshot?.friends.find(f=>f.id===id) ?? snapshot?.matchCandidates?.find(f=>f.id===id))
      ?.sharedGames.find(g=>g.slug===game)?.editionSlug);
  async function invite(friend: Friend, at: number, slug?: string) {
    const key=sentKey(friend.id,at,slug);
    const external = friend.sharedGames.find(g => g.slug === slug && slug?.startsWith("custom-"));
    const editionSlug = friend.sharedGames.find(g=>g.slug===slug)?.editionSlug;
    if (external) slug = undefined;
    if (at > now) {
      const title = external?.title || games.find(game => game.slug === slug)?.title;
      const draft = await plan(at, slug, title, editionSlug, external?.slug);
      await scheduler.invite(draft,friend.id);
    } else {
      const list = await request("/api/parties?discoverable=0");
      const party = list.myParties[0] || (await request("/api/parties","POST",{importedSlug:external?.slug,name:external?.title?.slice(0,60),gameSlug:slug,editionSlug,visibility:"friends"})).party;
      assertPartyChoice(party,slug,editionSlug,external?.slug);
      void usePartyStore.getState().fetchParties();
      const result = await request(`/api/parties/${party.id}/invite`,"POST",{friendIds:[friend.id],selection:party.selection});
      if (result.results?.[0]?.alreadyMember) return friend.username + " is already in your party.";
      if (result.results[0]?.status !== 201) throw Error(result.results[0]?.error || "Invite failed.");
    }
    setSent(old => [...old,key]);
    return `Invitation sent to ${friend.username}.`;
  }
  const pick = (id:string) => { setSelected(id); setMessage(""); };
  const at = chosen?.at || when || now;
  const alreadySent = sent.includes(sentKey(selected,at,chosen?.game.slug));
  const style = "new-button";
  const next = snapshot?.partyPlansEnabled ? partyHighlight(mine,snapshot?.nextParty,now) : null;
  const summary = next && <>
    <span><b>{next.label}</b><strong>{next.title}</strong><small>{next.detail}</small></span>
    <span>{next.action} <span aria-hidden>→</span></span>
  </>;
  const highlight = next && (next.kind === "party"
    ? <PartyLink className="pb-next-party" href={"/party/"+next.id}>{summary}</PartyLink>
    : <Link className="pb-next-party" href={"/events/"+next.id}>{summary}</Link>);
  return <PlayTogetherPanel highlight={highlight}>
    <label className="play-when">When <select value={when} onChange={e=>setWhen(Number(e.target.value))}><option value={0}>Now</option>{slots.map(t=><option key={t} value={t}>{new Date(t).getDate() !== new Date(now).getDate() ? "Tomorrow · " : ""}{clock(t)}</option>)}</select></label>
    <div className="home-play-actions">{when ? <button disabled={busy} className={style} onClick={()=>{setPlanningAt(when);setNotice("");planner.current?.showModal();}}>{plans[when] ? "View party plan" : "Plan a party"}</button> : next?.kind==="party" ? null : <PartyLink className={style} href={partyId ? `/party/${partyId}` : "/multiplayer?startParty=1"}>{partyId ? "Open your party" : "Start a Party"}</PartyLink>}
    {!when && <Link className={style} href="/hosting/servers">Launch Server</Link>}
    <button disabled={busy || !snapshot} className="new-button primary" onClick={()=>void run(async()=>{
      const start = when || Date.now();
      const result = await request("/api/friends/availability","PATCH",{timezone:Intl.DateTimeFormat().resolvedOptions().timeZone, window:{startsAt:new Date(start).toISOString(),endsAt:new Date(start+7200000).toISOString()}});
      setSnapshot(old=>old && {...old,availability:{...old.availability,window:result.window}});return snapshot?.availability.publishLooking ? "Available for two hours in Looking to Party." : "Available for two hours. Only your friends can see this window.";
    })}>{when ? `Free at ${clock(when)}` : "Free to Play Now"}</button></div>
    <div ref={groupSlot} hidden={!!when && !snapshot?.partyPlansEnabled} />
    <dialog ref={planner} className="home-play-dialog party-plan" aria-labelledby="party-plan-title" onClose={()=>setPlanningAt(0)}>
      <h2 id="party-plan-title">{plans[planningAt] ? "Your party is planned" : "Plan a party"}</h2>
      <p>{new Date(planningAt).toLocaleDateString([], {weekday:"long", month:"short", day:"numeric"})} · {clock(planningAt)} – {clock(planningAt + 7200000)}</p>
      <p>{plans[planningAt] ? "Open the party details or choose a friend to invite." : "Create an unlisted party, then invite your friends."}</p>
      {notice && <p role="status">{notice}</p>}
      <div className="home-play-dialog-actions">
        {plans[planningAt] ? <Link className="new-button primary" href={`/events/${plans[planningAt]}`}>Open party</Link> :
          <button className="new-button primary" disabled={busy} onClick={()=>void run(async()=>{await plan(planningAt);return "";})}>{busy ? "Creating party…" : "Create party"}</button>}
        <button className="new-button" onClick={()=>planner.current?.close()}>{plans[planningAt] ? "Back to friends" : "Close"}</button>
      </div>
    </dialog>    {snapshot?.availability.window && Date.parse(snapshot.availability.window.endsAt)>now && <p>Your window · {clock(Date.parse(snapshot.availability.window.startsAt))} – {clock(Date.parse(snapshot.availability.window.endsAt))} <button onClick={()=>void run(async()=>{await request("/api/friends/availability","PATCH",{timezone:snapshot.availability.timezone,window:null});setSnapshot(old=>old && {...old,availability:{...old.availability,window:null}});return "Window cleared.";})} disabled={busy}>Clear</button></p>}
    {when > 0 && plans[when] ? <Link href={`/events/${plans[when]}`}>Open scheduled party →</Link> : null}
    {/* Folded like the launcher's Home, so the panel stays level with the featured game. */}
    <details ref={details} className="play-details">
    <summary>{snapshot ? `${online.length} ${online.length===1?"friend":"friends"} online · ${matches.length} ${matches.length===1?"match":"matches"}` : "Friends and matches"}</summary>
    <section className="play-group">
    <h3>Next available</h3>
    {matches.slice(0,3).map(({friend,game,at:t,installed})=><div className="play-match" key={friend.id}><button onClick={()=>pick(friend.id)}><strong>{friend.username}<MultiPassBadge name={friend.username}/></strong> <span className="play-time">{t===now?"Free now":clock(t)}</span><small>{game.title} · {installed?"Both installed":"Free download"}</small></button>{friend.id && <button className={style} disabled={busy || sent.includes(sentKey(friend.id,t,game.slug))} onClick={()=>void run(()=>invite(friend,t,game.slug))}>{sent.includes(sentKey(friend.id,t,game.slug))?"Invited":"Invite"}</button>}</div>)}
    {snapshot && !matches.length && <p>No matching players in the next six hours.</p>}
    </section>
    <section className="play-group">
    <h3>Friends online</h3>
    {snapshot ? online.length ? <div className="play-friend-list">{online.map(f=><div key={f.id} className="home-play-friend"><button onClick={()=>pick(f.id)}>{f.username}<MultiPassBadge name={f.username}/></button>{f.playing && <small>Playing <Link href={`/games/${f.playing.slug}`}>{f.playing.title}</Link></small>}{f.openTo && <small>Open to {f.openTo.games.map((g,i)=><span key={g.slug}>{i>0&&", "}<Link href={`/games/${g.slug}`}>{g.title}</Link></span>)}{f.openTo.genres.join(", ")}{f.openTo.moreCount>0&&` +${f.openTo.moreCount} more`}{f.openTo.downloads&&" · free downloads OK"}</small>}</div>)}</div> : <p>No friends online right now.</p> : <p>Loading friends…</p>}
    </section>
    <section className="play-group">
    <div><h3>Play preferences</h3><button disabled={!snapshot} onClick={()=>{setNotice("");setPrefs(activePrefs);setEdit(!edit);}}>{edit?"Close":"Edit"}</button></div>
    <p>{activePrefs.mode==="any"?"Any multiplayer game":activePrefs.mode==="genres"?activePrefs.genres.join(", "):games.filter(g=>activePrefs.games.includes(g.slug)).map(g=>g.title).join(", ")} · {activePrefs.downloads?"Open to downloads":"Installed games"}</p>
    <dialog ref={dialog} className="home-play-dialog" aria-label="Play preferences" onCancel={()=>setEdit(false)} onClose={()=>setEdit(false)}><fieldset className="play-pref-sheet"><legend>Choose play preferences</legend><label>Games <select value={prefs.mode} onChange={e=>setPrefs({...prefs,mode:e.target.value as PlayPreferences["mode"]})}><option value="any">Any multiplayer game</option><option value="genres">Choose genres</option><option value="games">Choose games</option></select></label>
    {prefs.mode!=="any" && <><input aria-label="Filter options" placeholder="Search options" value={query} onChange={e=>setQuery(e.target.value)}/><div className="home-play-options">{(prefs.mode==="genres"?[...new Set(games.flatMap(g=>g.genres))].sort().map(name=>({slug:name,title:name})):games).filter(g=>g.title.toLowerCase().includes(query.toLowerCase())).map(g=>{const key=prefs.mode==="genres"?"genres":"games";return <label key={g.slug}><input type="checkbox" checked={prefs[key].includes(g.slug)} onChange={e=>setPrefs({...prefs,[key]:e.target.checked?[...prefs[key],g.slug]:prefs[key].filter(id=>id!==g.slug)})}/>{g.title}</label>;})}</div></>}
    <label><input type="checkbox" checked={prefs.downloads} onChange={e=>setPrefs({...prefs,downloads:e.target.checked})}/> Open to downloading free games</label>
    <div className="home-play-dialog-actions"><button className="new-button primary" disabled={busy} onClick={()=>void run(async()=>{const data=await request("/api/friends/availability","PATCH",prefs);setSnapshot(old=>old && {...old,preferences:data.preferences});setEdit(false);return "Preferences saved.";})}>Save preferences</button><button className="new-button" onClick={()=>setEdit(false)}>Cancel</button></div>{edit && notice && <p role="status">{notice}</p>}</fieldset></dialog>
    {!!snapshot?.recentGames?.length && <div className="play-recent"><small>Recently played</small><ul>{snapshot.recentGames.map(title=><li key={title}>{title}</li>)}</ul></div>}
    </section>
    </details>
    {target && <div><h3>{target.username}<MultiPassBadge name={target.username}/></h3><p>{target.recentGames?.length ? "Recently played · "+target.recentGames.join(", "):""}</p><button className={style} disabled={busy || alreadySent} onClick={()=>void run(()=>invite(target,at,chosen?.game.slug))}>{alreadySent?"Invited":at>now?`Invite for ${clock(at)}`:"Invite to party"}</button>
    <label>Message <input maxLength={500} value={message} onChange={e=>setMessage(e.target.value)} /></label><button disabled={busy || !message.trim()} onClick={()=>void run(async()=>{await request("/api/friends/message","POST",{friendId:selected,message});setMessage("");return "Message sent.";})}>Send message</button></div>}
    {!edit && !planningAt && notice && <p role="status">{notice}</p>}
    <div><Link href="/friends">Friends</Link> · <Link href="/multiplayer?section=schedule">Scheduled parties →</Link></div>
  </PlayTogetherPanel>;
}
