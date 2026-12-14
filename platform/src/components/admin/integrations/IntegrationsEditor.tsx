"use client";

import { useState } from "react";
import { catalogIntegrationsSchema, type CatalogIntegrations } from "@/lib/integrations/catalogConfig";

const EXAMPLE = `{
  "multiplayer": { "adapterType": "virtual-lan", "virtualLan": { "requiresBroadcast": true } },
  "couch": { "mode": "online" },
  "originalMultiplayer": "lan",
  "dedicatedServer": { "port": 27015, "portEnd": 27030, "protocol": "udp" },
  "playerCounter": { "provider": "steam-concurrent", "appId": 211600 }
}`;

/**
 * JSON editor for a game's catalog `integrations` block. Validated against
 * lib/integrations/catalogConfig.ts before it is sent; saved on its own path.
 */
export function IntegrationsEditor({ slug, initial }: { slug: string; initial: CatalogIntegrations | null }) {
  const [text, setText] = useState(() => (initial && Object.keys(initial).length ? JSON.stringify(initial, null, 2) : ""));
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function parse(raw: string): CatalogIntegrations | null | undefined {
    if (!raw.trim()) return null;
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (e) {
      setError(`Not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
      return undefined;
    }
    const result = catalogIntegrationsSchema.safeParse(json);
    if (!result.success) {
      const first = result.error.issues[0];
      setError(`${first?.path.join(".") || "integrations"}: ${first?.message || "invalid"}`);
      return undefined;
    }
    setError(null);
    return result.data;
  }

  async function save() {
    const value = parse(text);
    if (value === undefined) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/admin/games/${encodeURIComponent(slug)}/integrations`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ integrations: value }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      setNote("Saved. Party, couch, server and counter lookups pick it up within a minute.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (error) parse(e.target.value);
        }}
        spellCheck={false}
        rows={18}
        placeholder={EXAMPLE}
        className="w-full rounded-lg border border-input bg-secondary/40 p-3 font-mono text-xs outline-none focus:border-ring"
      />
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {note && <p className="text-sm text-emerald-600 dark:text-emerald-400">{note}</p>}
      <button type="button" onClick={save} disabled={busy} className="btn-primary">
        {busy ? "Saving…" : "Save integrations"}
      </button>
    </div>
  );
}
