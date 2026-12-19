"use client";
import { useState } from "react";
import { panelTour } from "@/lib/dedicatedHosting/panelTour";

export function PanelTour() {
  const [active, choose] = useState(0);
  const view = panelTour[active];
  return <section id="panel-tour" className="grid scroll-mt-24 items-center gap-7 rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/10 to-card p-5 md:grid-cols-[2fr_3fr] lg:p-9">
    <div className="space-y-4">
      <p className="text-xs font-bold uppercase tracking-widest text-primary">Control panel · Interactive demo</p>
      <h2 className="text-3xl font-bold tracking-tight">Run game night from the same place you play.</h2>
      <p className="text-muted-foreground">Manage your server on the web or in the launcher. In a match? Open the PlayBound overlay for quick changes without leaving the game.</p>
      <p className="text-xs text-muted-foreground">Sample data. Controls vary by game and your permissions.</p>
    </div>
    <div className="min-w-0 rounded-2xl border border-border bg-background p-4 shadow-xl sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><strong>Friday Night Arena</strong><span className="rounded-full bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-400">● Running · 3/8</span></div>
      <div className="my-5 flex flex-wrap gap-2" role="group" aria-label="Explore the control panel">
        {panelTour.map((tab,i)=><button type="button" key={tab.name} aria-pressed={active===i} onClick={()=>choose(i)} className="rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">{tab.name}</button>)}
      </div>
      <div aria-live="polite"><h3 className="font-bold">{view.headline}</h3><p className="mt-1 min-h-12 text-sm text-muted-foreground">{view.detail}</p>
        <dl className="mt-3 divide-y divide-border">{view.rows.map(([key,value])=><div key={key} className="flex justify-between gap-2 py-3 text-sm"><dt>{key}</dt><dd className="text-right font-mono text-primary">{value}</dd></div>)}</dl>
      </div>
    </div>
  </section>;
}
