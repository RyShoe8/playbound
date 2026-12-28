"use client";

import {OwnedStoreImportButton} from "./OwnedStoreLibraryPanel";
import {RetroProfile} from "./RetroProfile";
import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from "react";
import { platformAwards } from "../../public/library-owned/gamingProfile.mjs";
import type { PlatformGame } from "@/lib/gameActivity/platformAchievements";
import Link from "next/link";
import { Check } from "@/components/icons";
import type { ActivityPanel } from "@/lib/gameActivity/display";
import { ACHIEVEMENT_ICONS, type AchievementIconName } from "@/lib/gameActivity/achievementIcons";
import { ACHIEVEMENT_GROUPS, type AchievementTier } from "@/lib/gameActivity/stats";

type Badge = ActivityPanel["badges"][number];
const TIERS: AchievementTier[] = ["bronze", "silver", "gold", "platinum"];
const TIER_LABEL: Record<AchievementTier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  platinum: "Platinum",
};

function Glyph({ name, className }: { name: AchievementIconName; className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 256 256"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: ACHIEVEMENT_ICONS[name] }}
    />
  );
}

function fraction(b: Badge) {
  return Math.max(0, Math.min(1, b.value / Math.max(1, b.goal)));
}

function Medal({ b }: { b: Badge }) {
  return (
    <div className="ach-medal">
      <Glyph name={b.glyph} className="ach-glyph" />
      {!b.unlocked && <Glyph name="lock" className="ach-lock" />}
    </div>
  );
}

function Bar({ b }: { b: Badge }) {
  return (
    <div
      className="ach-bar"
      role="progressbar"
      aria-label={b.name}
      aria-valuemin={0}
      aria-valuemax={b.goal}
      aria-valuenow={Math.min(b.value, b.goal)}
    >
      <span style={{ width: `${(fraction(b) * 100).toFixed(1)}%` }} />
    </div>
  );
}

/** The closest locked badge, by share of its goal reached. */
function nextAchievement(badges: Badge[]) {
  let best: Badge | null = null;
  for (const b of badges) if (!b.unlocked && (!best || fraction(b) > fraction(best))) best = b;
  return best;
}

/** Same markup and classes as the launcher (launcher/renderer/gameActivity.js); styles in app/achievements.css. */
function Achievements({ data }: { data: ActivityPanel }) {
  const { badges } = data;
  const personal = !!data.personal;
  const earned = badges.filter((b) => b.unlocked).length;
  const next = personal ? nextAchievement(badges) : null;
  return (
    <section className="ach">
      <header className="ach-hero">
        <div
          className="ach-ring"
          style={{ "--p": badges.length ? (earned / badges.length).toFixed(3) : 0 } as CSSProperties}
        >
          <div>
            <strong>{personal ? earned : "–"}</strong>
            <span>of {badges.length}</span>
          </div>
        </div>
        <div>
          <h2>Achievements</h2>
          <p className="ach-sub">
            {personal ? `${earned} of ${badges.length} unlocked` : "Sign in to track your progress"} · Across all
            editions
          </p>
          <ul className="ach-tiers">
            {TIERS.map((t) => {
              const all = badges.filter((b) => b.tier === t);
              return all.length ? (
                <li key={t} data-tier={t}>
                  <b>
                    {all.filter((b) => b.unlocked).length}/{all.length}
                  </b>{" "}
                  {TIER_LABEL[t]}
                </li>
              ) : null;
            })}
          </ul>
        </div>
        {next && (
          <div className="ach-next" data-group={next.group} data-tier={next.tier}>
            <Medal b={next} />
            <div>
              <span className="ach-next-label">Next up</span>
              <div className="ach-status" style={{ marginTop: 2 }}>
                <strong>{next.name}</strong>
                <span>{next.progress}</span>
              </div>
              <p className="ach-sub" style={{ marginTop: 0 }}>
                {next.description}
              </p>
              {next.goal > 1 && <Bar b={next} />}
            </div>
          </div>
        )}
      </header>
      {ACHIEVEMENT_GROUPS.map((g) => {
        const list = badges.filter((b) => b.group === g.id);
        if (!list.length) return null;
        return (
          <section key={g.id} className="ach-group" data-group={g.id}>
            <h3 className="ach-group-title">
              <Glyph name={g.glyph} className="ach-group-icon" />
              {g.label}
              <span>
                {list.filter((b) => b.unlocked).length} / {list.length}
              </span>
            </h3>
            <ul className="ach-grid">
              {list.map((b) => (
                <li
                  key={b.name}
                  className="ach-card"
                  data-state={b.unlocked ? "earned" : "locked"}
                  data-group={b.group}
                  data-tier={b.tier}
                >
                  <Medal b={b} />
                  <div className="ach-body">
                    <div className="ach-name">
                      <h4>{b.name}</h4>
                      <span className="ach-tier">{TIER_LABEL[b.tier]}</span>
                    </div>
                    <p>{b.description}</p>
                    <div className="ach-status">
                      <span>{b.unlocked ? <><Check className="mr-1 inline-block size-3.5 align-[-0.15em]" />Unlocked</> : "Locked"}</span>
                      <span>{b.progress}</span>
                    </div>
                    {personal && !b.unlocked && b.goal > 1 && <Bar b={b} />}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="ach-foot">
        Each party counts once when two signed-in members launch this game together. Playtime updates after a session
        ends.
      </p>
    </section>
  );
}

function Rows({ rows }: { rows: string[][] }) {
  return (
    <dl className="mt-3 space-y-2 text-sm tabular-nums">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="max-w-[55%] text-right font-semibold wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type SteamAward = {name:string;earned:boolean;time:number};

function SteamProgress({ appId }: { appId:string }) {
  const [awards,setAwards]=useState<SteamAward[]>();
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const [limit,setLimit]=useState(12);
  const earned=awards?.filter(a=>a.earned).length??0;
  const [version,reload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const update=()=>{
      controller.abort();
      setBusy(true);setAwards(undefined);setError("");setLimit(12);
      reload(v=>v+1);
    };
    document.addEventListener("pb-accounts-changed",update);
    void (async()=>{
      try {
        const response=await fetch("/api/library/steam-achievements",{
          method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({appId}),signal:controller.signal,
        });
        const data=await response.json();
        if(!response.ok || !Array.isArray(data.awards))throw Error(data.error||"No progress available.");
        if(!controller.signal.aborted)setAwards((data.awards as SteamAward[]).sort((a,b)=>Number(b.earned)-Number(a.earned)||b.time-a.time));
      }catch(err){if(!controller.signal.aborted)setError(err instanceof Error?err.message:"Steam progress unavailable.");}
      finally{if(!controller.signal.aborted)setBusy(false);}
    })();
    return ()=>{controller.abort();document.removeEventListener("pb-accounts-changed",update)};
  },[appId,version]);
  return <section className="my-5 space-y-3 rounded-2xl border border-border bg-card p-5">
    <h2 className="font-semibold">Steam achievements</h2>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">{busy?"Checking Steam…":"Your profile can show Steam unlock counts. PlayBound medals are tracked separately."}</p>
      <OwnedStoreImportButton/>
    </div>
    {error&&<p role="alert" className="text-sm text-amber-500">{error}</p>}
    {awards&&<>
      <p role="status" className="text-sm">{earned} / {awards.length} unlocked</p>
      {awards.length>0&&<progress aria-label="Steam achievements" value={earned} max={awards.length} className="block h-2 w-full"/>}
      <ul className="divide-y divide-border">
        {awards.slice(0,limit).map((a,index)=><li key={index} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
          <span>{a.name}</span><span className={a.earned?"text-primary":"text-muted-foreground"}>
            {a.earned?(a.time?new Date(a.time*1000).toLocaleDateString():"Unlocked"):"Locked"}</span>
        </li>)}
      </ul>
      {awards.length>limit&&<button className="text-sm font-semibold text-primary" onClick={()=>setLimit(limit+24)}>Show more</button>}
    </>}
  </section>;
}

function ImportedAwards({game}:{game:PlatformGame}) {
  const host=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const node=host.current!;
    platformAwards(node,game);
    return ()=>node.replaceChildren();
  },[game]);
  return <section className="gp-service my-4">
    <h3>{game.store} · {game.earned.length} / {game.earned.length+game.locked.length} unlocked · Imported</h3>
    <div ref={host}/>
  </section>;
}

export function GameActivity({ slug, title, achievements = false, steamAppId, estimates, achievementsHref }: { estimates?:ReactNode; achievementsHref?:string; slug: string; title?:string; achievements?: boolean; steamAppId?: string | null }) {
  const [result, setResult] = useState<{ slug: string; data: (ActivityPanel & {platformGames?: PlatformGame[]}) | null }>();
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      game: slug,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      offset: String(-new Date().getTimezoneOffset()),
    });
    fetch("/api/game-activity?" + query, { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setResult({ slug, data }))
      .catch(() => {
        if (!controller.signal.aborted) setResult({ slug, data: null });
      });
    return () => controller.abort();
  }, [slug]);
  const stats = result?.slug === slug ? result.data : null;
  const values = Object.fromEntries(stats?.personal ?? []);
  const href = achievementsHref || "/games/" + encodeURIComponent(slug) + "?tab=achievements";
  const playtime = <section className="game-panel game-completion pb-journey">
    <h2>Playtime</h2>
    {stats?.personal && <div className="pb-player-time" aria-label="PlayBound activity across editions">
      {[[stats.total,"Played"],[values.Sessions,"Sessions"],[values["Last played"],"Last played"]].map(([value,label]) =>
        <Link key={label} href={href}><strong>{value}</strong><small>{label}</small></Link>)}
    </div>}
    {estimates}
  </section>;
  if (!achievements && !stats) return playtime;
  if (result?.slug !== slug)
    return (
      <div role="status" className="animate-pulse rounded-xl bg-muted/30 p-5 text-sm">
        Loading game activity…
      </div>
    );
  const data = result.data;
  if (!data)
    return <><p className="text-sm text-muted-foreground">Game activity is temporarily unavailable.</p>{achievements&&<RetroProfile slug={slug} title={title}/>}</>;
  const { earned, badges, personal } = data;
  const summary = personal ? earned + " / " + badges.length + " unlocked" : "Sign in to track your progress";
  const bar = (
    <progress
      className="mt-2 block h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary"
      aria-label="Achievements unlocked"
      value={earned}
      max={badges.length}
    />
  );
  if (achievements) return <>
    <RetroProfile slug={slug} title={title}/>
    {data.platformGames?.map(game=><ImportedAwards key={game.id} game={game}/>)}
    <Achievements data={data} />
    {personal && steamAppId && /^[1-9]\d{0,9}$/.test(steamAppId) && <SteamProgress key={steamAppId} appId={steamAppId}/>}
  </>;
  return <>
    {playtime}
    <details className="game-panel pb-activity">
      <summary>Game activity · Last 30 days</summary>
      <Rows rows={data.community} />
      <p className="mt-3 text-xs text-muted-foreground">
        Completed PlayBound sessions across editions. Busiest start hour in your local time.
      </p>
      {personal && (
        <details className="mt-4 border-t border-border pt-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Your activity <span className="float-right text-primary">{data.total}</span>
          </summary>
          <Rows rows={personal} />
          <p className="mt-3 text-xs text-muted-foreground">
            Lifetime recorded runtime includes idle time. Ranking appears from 10 players.
          </p>
        </details>
      )}
      <Link
        href={href}
        className="mt-4 block border-t border-border pt-3 text-sm hover:text-primary"
      >
        <strong>Achievements →</strong>
        <span className="mt-1 block text-xs text-muted-foreground">{summary}</span>
        {personal && bar}
      </Link>
    </details>
  </>;
}
