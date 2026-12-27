"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function StartPlayButton({ code }: { code: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/play/${encodeURIComponent(code)}`, { method: "POST" });
      const data = await res.json();
      if (res.ok) return router.push(`/party/${encodeURIComponent(data.partyId)}?via=discord`);
      setError(data.error || "Couldn’t open the party. Try again.");
    } catch {
      setError("Couldn’t open the party. Try again.");
    }
    setBusy(false);
  }

  return (
    <div>
      <button type="button" onClick={() => void start()} disabled={busy}
        className="rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-60">
        {busy ? "Opening…" : "Open party"}
      </button>
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
