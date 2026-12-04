"use client";
import { useState } from "react";

export default function CloudSaveStoragePage() {
  const [result, setResult] = useState("Ready to check storage.");
  const [busy, setBusy] = useState(false);
  async function run(action: "status" | "probe" | "migrate") {
    setBusy(true);
    try {
      let cursor: string | undefined, verified = 0, copied = 0;
      do {
        const response = await fetch("/api/admin/cloud-save-storage", action === "status" ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, cursor }) });
        const data = await response.json();
        if (!response.ok) throw Error(`${data.error} (${[data.stage, data.code, data.status ?? response.status].filter(Boolean).join(" / ")})`);
        if (action !== "migrate") { setResult(JSON.stringify(data, null, 2)); break; }
        verified += data.verified; copied += data.copied;
        setResult(`${data.complete ? "Migration complete" : "Migrating"}: ${verified} archives checksum-verified, ${copied} copied. R2 originals retained.`);
        cursor = data.cursor ?? undefined;
      } while (cursor);
    } catch (error) { setResult(error instanceof Error ? error.message : "Storage operation failed"); }
    finally { setBusy(false); }
  }
  return <div className="mx-auto max-w-3xl space-y-6 p-6">
    <h1 className="text-2xl font-bold">Cloud save storage</h1>
    <p>Cloud saves use private Rogly S3 storage for uploads, restores and retention. The private upload/download probe must pass before storage is activated. Older R2 saves are not used by players; the optional migration tool retains originals and verifies copied files without using this computer’s disk.</p>
    <div className="flex flex-wrap gap-3">
      {([ ["status", "Check storage"], ["probe", "Test private upload and download"], ["migrate", "Migrate and verify existing saves"] ] as const).map(([action, label]) => <button key={action} disabled={busy} onClick={() => run(action)} className="rounded-lg border border-border bg-secondary px-4 py-2 disabled:opacity-50">{label}</button>)}
    </div>
    <pre role="status" className="whitespace-pre-wrap break-words rounded-lg bg-secondary p-4">{result}</pre>
  </div>;
}
