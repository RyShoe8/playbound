"use client";

import { useState, type FormEvent } from "react";
import { discoveryReport } from "@/lib/publicFacts/discovery";
import { SITE_URL } from "@/lib/site";

const ratio = (n: number, d: number) => d ? (100*n/d).toFixed(1) + "%" : "—";
export function SearchReport() {
  const [report, setReport] = useState<ReturnType<typeof discoveryReport>>();
  const [error, setError] = useState("");
  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReport(undefined);
    setError("");
    const values = new FormData(event.currentTarget);
    async function read(key: string) {
      const file = values.get(key);
      if (!(file instanceof File) || file.size > 25000000) throw new Error();
      return JSON.parse(await file.text());
    }
    try {
      setReport(discoveryReport(await read("audit"), await read("performance"), SITE_URL));
    } catch { setError("Check both JSON exports, date range and totals. Each file must be under 25 MB."); }
  }
  return <section className="space-y-3 rounded-2xl border border-border p-5">
    <h2 className="text-xl font-bold">Search visibility and guide priorities</h2>
    <p className="text-sm text-muted-foreground">Compare a catalog audit with search, indexing, citation and player exports for the same period. Files are processed in this tab. Search terms are omitted from the report.</p>
    <form onSubmit={load} className="flex flex-wrap items-end gap-4 text-sm">
      <label>Catalog audit<input required className="block max-w-full" type="file" name="audit" accept=".json"/></label>
      <label>Period results<input required className="block max-w-full" type="file" name="performance" accept=".json"/></label>
      <button className="rounded-md border border-border px-3 py-2">Compare families</button>
    </form>
    <p role="status">{error}</p>
    {report && <>
      <p>{report.source === "fixtures" && "Offline fixtures · "}{report.start} to {report.end} · {report.unmapped} unmapped search rows</p>
      <div className="max-h-[33rem] overflow-auto"><table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-card"><tr>{["Game","Non-brand clicks / impressions","CTR · 1–3 / 4–10 / 11+","Queries","Indexed","Primary action rate","Installs","Citations / responses","AI visits","Review priorities"].map(label =>
          <th key={label} className="p-2">{label}</th>)}</tr></thead>
        <tbody>{report.families.map(r => {
          const m = r.metrics;
          return <tr key={r.game} className="border-t border-border align-top [&>td]:p-2">
            <th className="p-2">{r.game}</th><td>{r.clicks} / {r.impressions}</td><td>{r.bands.map(b => ratio(b.clicks,b.impressions)).join(" / ")}</td>
            <td>{r.queryCount}</td><td><details><summary>{r.indexed}/{r.eligible}</summary>{r.indexingIssues.map(v => <p key={v}>{v}</p>)}</details></td>
            <td>{m ? ratio(m.actions,m.entrances) : "—"}</td><td>{m?.installs ?? "—"}</td>
            <td>{m ? m.citations + " / " + m.eligibleResponses : "—"}</td><td>{m?.referralSessions ?? "—"}</td>
            <td className="min-w-56">{r.opportunities.map(o => <p key={o.topic}>{o.topic} · {o.impressions} impressions · {o.action}</p>)}{r.issues.join(" · ")}</td>
          </tr>;
        })}</tbody>
      </table></div>
    </>}
  </section>;
}
