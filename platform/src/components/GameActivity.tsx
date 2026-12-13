"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ActivityPanel } from "@/lib/gameActivity/display";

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
  if (achievements)
    return (
      <section>
        <div className="mb-5 rounded-xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">Game achievements</h2>
          <p className="text-sm text-muted-foreground">{summary} · Across all editions</p>
          {personal && bar}
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {badges.map((b) => (
            <li
              key={b.name}
              className={
                "flex gap-3 rounded-xl border p-4 " +
                (b.unlocked ? "border-primary/40 bg-primary/5" : "border-border bg-card")
              }
            >
              <span aria-hidden className={"text-3xl " + (b.unlocked ? "" : "grayscale")}>
                {b.icon}
              </span>
              <div className="grow">
                <h3 className="font-bold">{b.name}</h3>
                <p className="text-sm text-muted-foreground">{b.description}</p>
                <div className="mt-2 flex justify-between gap-2 text-xs font-semibold">
                  <span className={b.unlocked ? "text-primary" : "text-muted-foreground"}>
                    {b.unlocked ? "✓ Unlocked" : "Locked"}
                  </span>
                  {b.progress}
                </div>
                {b.progress && !b.unlocked && (
                  <progress
                    aria-label={b.name}
                    className="mt-2 block h-1 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary"
                    value={b.value}
                    max={b.goal}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted-foreground">
          Each party counts once when two signed-in members launch this game together. Playtime updates after
          a session ends.
        </p>
      </section>
    );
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
