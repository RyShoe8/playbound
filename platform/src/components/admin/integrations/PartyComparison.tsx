"use client";

import { useState } from "react";
import { comparePartyLists } from "@/lib/multiplayer/partyCoverage";

async function readPublic(path: string) {
  // An admin session would include Ready and Testing games.
  const response = await fetch(path, { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error("Public catalog unavailable");
  return response.json();
}

export function PartyComparison({ eligible }: { eligible: { slug: string }[] }) {
  const [result, setResult] = useState<ReturnType<typeof comparePartyLists> | "loading" | "error" | null>(null);
  async function compare() {
    setResult("loading");
    try {
      const [launcher, promo] = await Promise.all([
        readPublic("/api/launcher/catalog"), readPublic("/api/launcher/hosting-promo"),
      ]);
      setResult(comparePartyLists(eligible, launcher.games, promo.partyGames));
    } catch {
      setResult("error");
    }
  }
  return <div className="text-sm space-y-2">
    <button type="button" disabled={result === "loading"} onClick={compare} className="font-semibold text-primary underline">
      {result === "loading" ? "Comparing public lists…" : "Compare with public launcher and marketing"}
    </button>
    <div role="status">
      {result === "error" && "Couldn’t verify both public lists. Check for missing data or duplicate slugs and retry."}
      {result && typeof result === "object" && <>
        <p>Published eligibility {result.expected} · Launcher {result.launcher} · Marketing {result.marketing} · {result.differences.length ? `${result.differences.length} mismatched games` : "All games match"}</p>
        {result.differences.length > 0 && <>
          <p className="text-muted-foreground">Public caches can lag after edits. Refresh this page and recheck after the caches update.</p>
          <div className="max-h-64 overflow-auto"><table className="w-full text-left">
            <thead><tr><th>Game slug</th><th>Expected</th><th>Launcher</th><th>Marketing</th></tr></thead>
            <tbody>{result.differences.map(row => <tr key={row.slug}>
              <td className="pr-3">{row.slug}</td><td>{row.expected ? "Yes" : "No"}</td><td>{row.launcher ? "Yes" : "No"}</td><td>{row.marketing ? "Yes" : "No"}</td>
            </tr>)}</tbody>
          </table></div>
        </>}
      </>}
    </div>
  </div>;
}
