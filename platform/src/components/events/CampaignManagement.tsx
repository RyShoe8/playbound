"use client";

import Link from "next/link";
import { useState } from "react";
import type { campaignAvailability } from "@/lib/events/campaignAvailability.server";

type Rows = Awaited<ReturnType<typeof campaignAvailability>>;

export function CampaignManagement({ initial, canManage }: { initial: Rows; canManage: boolean }) {
  const [rows, setRows] = useState(initial);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  async function toggle(row: Rows[number]) {
    setPending(row.key);
    setError("");
    try {
      const response = await fetch("/api/admin/events/campaigns", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: row.key, active: !row.active }),
      });
      if (!response.ok) throw Error();
      const saved = await response.json();
      setRows(prev => prev.map(r => r.key === saved.key ? { ...r, active: saved.active } : r));
    } catch {
      setError("Couldn’t save " + row.title + ". Refresh to check its status and try again.");
    } finally {
      setPending("");
    }
  }

  const open = rows.filter(row => row.active && !row.issue).length;
  const sharedIssue = rows[0]?.issue && rows.every(row => row.issue === rows[0].issue) ? rows[0].issue : null;
  const games = [...new Set(rows.filter(row => row.library).map(row => row.game))];
  const line = (row: Rows[number]) => <li key={row.key} className="flex items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <Link className="font-semibold hover:underline" href={"/events/campaigns/" + row.key}>{row.title}</Link>
          <span className="block text-xs text-muted-foreground sm:ml-2 sm:inline">{row.game}</span>
          {row.issue?.startsWith("Missing ") ? <p className="text-xs text-amber-500">{row.issue}</p> : !sharedIssue && row.issue && (row.active || row.slug==="valorant") && <p className="text-xs text-amber-500">{row.issue} · {row.slug==="valorant"
            ? <Link className="underline" href="/events/riot">View account setup</Link>
            : <Link className="underline" href="/admin/connect/game-servers#capabilities">Check servers</Link>}</p>}
          <Checklist items={row.checklist}/>
        </div>
        <div className="flex shrink-0 items-center gap-3 text-sm">
          <span className={row.active && !row.issue ? "text-emerald-500" : "text-muted-foreground"}>
            {pending === row.key ? "Saving…" : !row.active ? "Inactive" : row.issue && !sharedIssue ? "Active · Offline" : "Active"}
          </span>
          {canManage && <button type="button" role="switch" aria-label={row.title} aria-checked={row.active}
            disabled={!!pending} onClick={() => void toggle(row)}
            className="relative h-6 w-11 rounded-full bg-muted-foreground/50 transition-colors aria-checked:bg-primary disabled:opacity-60">
            <span className={"absolute left-1 top-1 size-4 rounded-full bg-white shadow transition-transform " + (row.active ? "translate-x-5" : "")}/>
          </button>}
        </div>
      </li>;
  return <section id="campaigns" className="rounded-2xl border border-border bg-card px-4 sm:px-5">
    <header className="flex flex-wrap items-center justify-between gap-2 pt-4">
      <h2 className="text-lg font-bold">Campaigns <span aria-live="polite" className="ml-2 text-sm font-normal text-muted-foreground">{open} open for new groups</span></h2>
      <Link className="text-sm font-semibold text-primary" href="/admin/analytics/campaigns">View analytics →</Link>
    </header>
    <p className="pb-3 text-sm text-muted-foreground">Switch off a campaign to pause new starts. Groups already playing can finish.</p>
    {sharedIssue && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-500">
      <span>{sharedIssue}. Active campaigns will open when rooms are ready.</span>
      <Link className="font-semibold underline" href="/admin/connect/game-servers#capabilities">Check servers</Link>
    </div>}
    <ul className="divide-y divide-border border-t border-border">{rows.filter(row => !row.library).map(line)}</ul>
    {games.map(game => {
      const group = rows.filter(row => row.library && row.game === game);
      const ready = group.filter(row => row.checklist.every(item => item.state !== "missing")).length;
      return <details key={game} className="border-t border-border py-3">
        <summary className="cursor-pointer font-semibold">{game} community campaigns
          <span className="ml-2 text-sm font-normal text-muted-foreground">{ready} of {group.length} have everything they need · {group.filter(row => row.active).length} active</span></summary>
        <ul className="divide-y divide-border">{group.map(line)}</ul>
      </details>;
    })}
    {error && <p role="alert" className="pb-3 text-sm text-red-500">{error}</p>}
  </section>;
}

const marks = { ready: ["✓", "text-emerald-500", "Ready"], partial: ["–", "text-amber-500", "Partly"], missing: ["✕", "text-red-500", "Missing"] } as const;
/** What the campaign's base data needs, and what is still missing. */
function Checklist({ items }: { items: Rows[number]["checklist"] }) {
  const ready = items.filter(item => item.state !== "missing").length;
  return <details className="mt-1 text-xs text-muted-foreground">
    <summary className="cursor-pointer">Checklist · {ready} of {items.length}</summary>
    <ul className="mt-2 space-y-1">{items.map(item => <li key={item.id}>
      <span className={marks[item.state][1]} role="img" aria-label={marks[item.state][2]}>{marks[item.state][0]}</span> <strong className="font-semibold text-foreground">{item.label}</strong> · {item.detail}
    </li>)}</ul>
  </details>;
}
