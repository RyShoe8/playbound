"use client";

import {CampaignChecklist} from "./CampaignChecklist";
import Link from "next/link";
import { useState } from "react";
import type { campaignAvailability } from "@/lib/events/campaignAvailability.server";

type Rows = Awaited<ReturnType<typeof campaignAvailability>>;

export function CampaignManagement({ initial, canManage }: { initial: Rows; canManage: boolean }) {
  const [rows, setRows] = useState(initial);
  const [filter,setFilter]=useState("");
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
  return <section id="campaigns" className="rounded-2xl border border-border bg-card px-4 sm:px-5">
    <header className="flex flex-wrap items-center justify-between gap-2 pt-4">
      <h2 className="text-lg font-bold">Campaigns <span aria-live="polite" className="ml-2 text-sm font-normal text-muted-foreground">{open} open for new groups</span></h2>
      <Link className="text-sm font-semibold text-primary" href="/admin/analytics/campaigns">View analytics →</Link>
    </header>
    <p className="pb-3 text-sm text-muted-foreground">Switch off a campaign to pause new starts. Groups already playing can finish. Party playtests use a shared scorecard and do not award verified wins.</p>
    {sharedIssue && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-500">
      <span>{sharedIssue}. Active campaigns will open when rooms are ready.</span>
      <Link className="font-semibold underline" href="/admin/connect/game-servers#capabilities">Check servers</Link>
    </div>}
    <input type="search" aria-label="Filter campaigns" placeholder="Find a game or campaign" value={filter}
      onChange={e=>setFilter(e.target.value)} className="mb-2 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"/>
    <ul className="max-h-[32rem] overflow-auto divide-y divide-border border-t border-border">
      {rows.filter(row=>(row.game+" "+row.title).toLowerCase().includes(filter.trim().toLowerCase())).map(row => <li key={row.key} className="flex items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <Link className="font-semibold hover:underline" href={"/events/campaigns/" + row.key}>{row.title}</Link>
          <span className="block text-xs text-muted-foreground sm:ml-2 sm:inline">{row.game}{row.trial?" · Party playtest":""}</span>
          {!sharedIssue && row.issue && <p className="text-xs text-amber-500">{row.issue} · {row.slug==="valorant"
            ? <Link className="underline" href="/events/riot">View account setup</Link>
            : <Link className="underline" href="/admin/connect/game-servers#capabilities">Check servers</Link>}</p>}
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
      </li>)}
    </ul>
    <CampaignChecklist/>
    {error && <p role="alert" className="pb-3 text-sm text-red-500">{error}</p>}
  </section>;
}
