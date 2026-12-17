"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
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
                      <span>{b.unlocked ? "✓ Unlocked" : "Locked"}</span>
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

export function GameActivity({ slug, achievements = false }: { slug: string; achievements?: boolean }) {
  const [result, setResult] = useState<{ slug: string; data: ActivityPanel | null }>();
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
  if (result?.slug !== slug)
    return (
      <div role="status" className="animate-pulse rounded-xl bg-muted/30 p-5 text-sm">
        Loading game activity…
      </div>
    );
  const data = result.data;
  if (!data)
    return <p className="text-sm text-muted-foreground">Game activity is temporarily unavailable.</p>;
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
  if (achievements) return <Achievements data={data} />;
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-bold tracking-wide uppercase">Last 30 days</h2>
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
        href={`/games/${encodeURIComponent(slug)}?tab=achievements`}
        className="mt-4 block border-t border-border pt-3 text-sm hover:text-primary"
      >
        <strong>Achievements →</strong>
        <span className="mt-1 block text-xs text-muted-foreground">{summary}</span>
        {personal && bar}
      </Link>
    </section>
  );
}
