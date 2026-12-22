"use client";

import { useState } from "react";
import { readReports, requirement, type LocalReport } from "@/lib/selfHosted/localReport";

export function PreparedGameReport({report,onChange}:{
  report:LocalReport|null;
  onChange:(report:LocalReport|null)=>void;
}) {
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const blocked=report && [...report.entries.values()].filter(entry=>entry.blocked).length;
  return <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
    <div className="min-w-48 flex-1">
      <strong aria-live="polite">{report
        ? report.kind+" report · "+report.entries.size+" games · "+blocked+" need attention"
        : "Inspect a prepared host"}</strong>
      <p className="text-xs text-muted-foreground">Open host, staging or desktop JSON reports from one batch.
        Files stay in this tab. Snapshots never change approvals or test results.</p>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
    <label className="cursor-pointer rounded-lg bg-secondary px-3 py-2 font-medium focus-within:ring-2">
      {busy?"Reading…":report?"Replace report":"Open reports"}
      <input type="file" accept=".json,application/json" multiple disabled={busy} className="sr-only"
        onChange={async e=>{
          const files=Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value="";
          if (!files.length) return;
          setBusy(true);
          setError("");
          try { onChange(await readReports(files)); }
          catch (err) {
            onChange(null);
            setError(err instanceof Error ? err.message : "Unable to read report.");
          } finally { setBusy(false); }
        }}/>
    </label>
    {report && <button type="button" className="underline" disabled={busy}
      onClick={()=>{setError("");onChange(null);}}>Clear</button>}
  </div>;
}

export function PackageDetails({id}:{id:string}) {
  const [copied,setCopied]=useState("");
  const spec=requirement(id);
  if (!spec) return null;
  const command = "sudo python3 -I -B /opt/playbound-host/agent/tools/install-forge-runtime.py --provision /srv/staging "+id;
  return <details className="mt-1">
    <summary className="cursor-pointer text-primary">Package details</summary>
    <div className="mt-1 min-w-48 space-y-1 break-words text-muted-foreground">
      {spec.app && <p>SteamCMD app {spec.app} · {"depotPlatform" in spec && spec.depotPlatform==="windows" ? "Windows files require Wine on Ubuntu" : "Linux"}</p>}
      {spec.archive && <p>Reviewed build {spec.publisherBuild} · {spec.archive}</p>}
      {"ownerInstall" in spec && <p>Use your original GOG install at <code>/srv/staging/{spec.ownerInstall.folder}</code>.
        {spec.ownerInstall.engineArchive
          ? " PlayBound downloads the Linux server engine. For offline setup, include "+spec.ownerInstall.engineArchive+" in /srv/staging."
          : " This server needs Wine with 32-bit support."} Saves and personal settings stay out of the server.</p>}
      <p>{"ownerInstall" in spec ? "Or use a prepared server folder" : "Folder"} <code>{spec.directory}</code></p>
      {!!spec.engines.length && <p>Engine · {spec.engines.join(" or ")}</p>}
      {!!spec.requiredFiles.length && <ul className="list-inside list-disc">
        {spec.requiredFiles.map(file=><li key={file}>{file}</li>)}
      </ul>}
      {!!spec.companions.length && <p>Additional downloads · {spec.companions.join(", ")}</p>}
      {!!spec.ownerFolders.length && <p>Supply your files in {spec.ownerFolders.map(folder=>spec.directory+".data/"+folder).join(", ")}</p>}
      <p>{spec.next}</p>
      <p>On a stopped Ubuntu host with the private runtime installed, place any required files in /srv/staging. This downloads available packages and adds a disabled profile for testing.</p>
      <code className="block select-all">{command}</code>
      <button type="button" className="text-primary" onClick={async ()=>{
        try { await navigator.clipboard.writeText(command); setCopied("Copied"); }
        catch { setCopied("Select the command above to copy it"); }
      }}>{copied || "Copy setup command"}</button>
    </div>
  </details>;
}
