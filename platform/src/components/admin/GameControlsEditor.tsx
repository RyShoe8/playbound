"use client";

import { useState } from "react";
import { gameControlsSchema } from "@/lib/controls/schema";
import type { GameControls } from "@/lib/controls/types";

/** Saves only controls, so documenting bindings cannot overwrite editorial work. */
export function GameControlsEditor({ slug, initial }: {
  slug: string;
  initial?: GameControls | null;
}) {
  const [draft, setDraft] = useState(() => JSON.stringify(initial ?? { schemes: [] }, null, 2));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save() {
    setMessage("");
    let controls;
    try {
      controls = gameControlsSchema.parse(JSON.parse(draft));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Check the controls JSON.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/games/${encodeURIComponent(slug)}/controls`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ controls }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save controls.");
      setDraft(JSON.stringify(result.controls, null, 2));
      setMessage("Controls saved. No other game fields were changed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save controls.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="space-y-3">
    <p className="text-sm text-muted-foreground">Document keyboard, controller, wheel, flightstick, touch or VR bindings. Use “vr” for tracked controllers. Include a source URL and mark verified only after testing.</p>
    <label htmlFor="game-controls-json" className="block text-sm font-semibold">Control schemes JSON</label>
    <textarea id="game-controls-json" value={draft} onChange={event => setDraft(event.target.value)} disabled={busy} rows={16} spellCheck={false} className="w-full rounded-lg border border-input bg-secondary/50 p-3 font-mono text-xs" />
    <button type="button" onClick={save} disabled={busy} className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-60">{busy ? "Saving controls…" : "Save controls only"}</button>
    {message && <p role="status" className="whitespace-pre-wrap text-sm">{message}</p>}
  </div>;
}
