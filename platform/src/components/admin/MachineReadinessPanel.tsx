"use client";

import { PreparedGameReport, PackageDetails } from "./PreparedGameReport";
import type { LocalReport } from "@/lib/selfHosted/localReport";
import { useState } from "react";
import type { MachineReadiness } from "@/lib/selfHosted/machineReadiness";

const workflow = "https://github.com/RyShoe8/playbound/actions";
const labels = {
  passed: "Passed", failed: "Failed", stale: "Retest build",
  untested: "Untested", missing: "Files missing",
};
const field = "rounded-lg border border-border bg-background px-3 py-2 text-sm";
export function MachineReadinessPanel({ data, canManage }: {
  data: MachineReadiness;
  canManage: boolean;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All options");
  const [snapshot,setSnapshot]=useState<LocalReport|null>(null);
  const report=canManage ? snapshot : null;
  const rows = data.rows.filter(r =>
    [r.title, r.key, r.recipe].join(" ").toLowerCase().includes(search.trim().toLowerCase()) &&
    (filter === "All options" ||
      (filter === "In report" && report?.entries.has(r.id)) ||
      (filter === "Needs attention" && report?.entries.get(r.id)?.blocked) ||
      (filter === "Ubuntu installer" && r.ubuntu === "Installer") ||
      (filter === "Requires preparation" && (r.ubuntu !== "Installer" || r.windows === "Owner files")) ||
      (filter === "Windows trial" && r.windows === "Trial") ||
      (filter === "Check mapping" && !r.mapped) ||
      (filter === "Tests outstanding" && r.tests.some(t => t && t !== "passed")) ||
      (filter === "Failed checks" && r.tests.some(t => t === "failed" || t === "missing")))
  );
  const recipes = new Set(data.rows.map(r => r.recipe)).size;
  return (
    <details className="rounded-xl border border-border bg-card">
      <summary className="cursor-pointer p-4 text-sm font-semibold">
        Forge &amp; Orbit · {recipes} recipes · {data.rows.length} server options
      </summary>
      <div className="space-y-3 px-4 pb-4 text-sm">
        <div className="flex flex-wrap gap-2">
          {(["forge","orbit"] as const).map(product =>
            <span key={product} className="rounded-lg bg-secondary px-3 py-2">
              <strong className="capitalize">{product}</strong> · Enrollment {data[product] ? "enabled" : "closed"}
            </span>)}
          <span className="rounded-lg bg-secondary px-3 py-2">
            Windows · {data.windowsSigned ? "Signed package configured" : "Signed service required"}
          </span>
        </div>
        <p className="text-muted-foreground">
          Forge and Orbit share the host installer. Tests check local rooms on clean machines.
          Orbit still needs a cloud connection test. Each paired machine reports its own installed games.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {data.runs.map(({image,run,date,stale},i) => (
            <div className="rounded-lg border border-border p-3" key={image}>
              <strong>{image}</strong>
              <p>{data.rows.filter(r => r.tests[i] === "passed").length} of{" "}
                {data.rows.filter(r => r.tests[i] !== null).length} options passed</p>
              {run ? <a className="text-primary underline" href={workflow+"/runs/"+run}>
                {stale ? "Build changed · retest" : date?.slice(0,10)} · View run
              </a> : <span className="text-muted-foreground">No results imported</span>}
            </div>
          ))}
        </div>
        {canManage && <PreparedGameReport report={report} onChange={value=>{
          setSnapshot(value);
          setSearch("");
          setFilter(value?"In report":"All options");
        }}/>}
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" className={field+" min-w-0 flex-1"} placeholder="Search games, editions or recipes"
            aria-label="Search Forge and Orbit" value={search} onChange={e=>setSearch(e.target.value)} />
          <select className={field} aria-label="Filter machine checks" value={filter} onChange={e=>setFilter(e.target.value)}>
            {["All options",...(report?["In report","Needs attention"]:[]),"Ubuntu installer","Requires preparation","Windows trial","Check mapping","Tests outstanding","Failed checks"].map(v=><option key={v}>{v}</option>)}
          </select>
          {canManage && <a className="text-primary underline" href={workflow+"/workflows/self-hosted-qualification.yml"}>
            Open qualification workflow ↗
          </a>}
        </div>
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-card">
              <tr>{["Game / edition", ...(report?[report.kind+" snapshot"]:[]), "Arena VPS", "Ubuntu", "Windows", ...data.runs.map(r=>r.image)].map(v=>
                <th key={v} scope="col" className="whitespace-nowrap p-2">{v}</th>)}</tr>
            </thead>
            <tbody>{rows.map(r=>
              <tr key={r.id} className="border-t border-border">
                <th scope="row" className="p-2">{r.title}
                  <span className="block font-normal text-muted-foreground">{r.id}{!r.published && " · Unpublished"}</span>
                </th>
                {report && <td className="p-2">
                  {report.entries.has(r.id) ? <>
                    <strong className={report.entries.get(r.id)?.blocked?"text-amber-600":"text-foreground"}>
                      {report.entries.get(r.id)?.label}
                    </strong>
                    <span className="block text-muted-foreground">{report.entries.get(r.id)?.next}</span>
                  </> : "—"}
                </td>}
                <td className="p-2">{r.arena}</td>
                <td className="p-2">{r.ubuntu}{canManage && <PackageDetails id={r.id}/>}</td>
                <td className="p-2">{r.windows}</td>
                {r.tests.map((result,i)=><td className="p-2" key={i}>
                  {result ? labels[result] : "—"}
                </td>)}
              </tr>)}</tbody>
          </table>
          {!rows.length && <p className="p-3">No matching server options.</p>}
        </div>
      </div>
    </details>
  );
}
