"use client";

import { useCallback, useEffect, useState } from "react";
import type { ServerCommandChoice } from "@/lib/serverControl/commandCatalog";

type Player = { id: string; name: string };

export function PartyServerRuntime({ partyId, canEdit, commands, gameSlug }: {
  partyId: string;
  canEdit: boolean;
  commands: ServerCommandChoice[];
  gameSlug: string;
}) {
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [selected, setSelected] = useState("");
  const [argument, setArgument] = useState("");
  const [raw, setRaw] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `/api/parties/${encodeURIComponent(partyId)}/server-runtime`;
  const choice = commands.find(item => item.id === selected);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(url);
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      setPlayers(data.players);
    } catch { setPlayers(null); }
  }, [url]);
  useEffect(() => {
    const initial = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), 15000);
    return () => { clearTimeout(initial); clearInterval(timer); };
  }, [refresh]);

  async function send(body: { presetId: string; argument: string } | { command: string }) {
    if (busy || !canEdit) return;
    setBusy(true);
    try {
      const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) { setMessage(data.error || "Could not send the command"); return; }
      setMessage(data.output || "Command sent. The game returned no text.");
      await refresh();
    } catch { setMessage("Could not reach the server"); }
    finally { setBusy(false); }
  }

  return <section className="space-y-3 rounded-lg border border-border p-3">
    <h4 className="font-semibold text-sm">Players and game console</h4>
    {players === null ? <p className="text-xs text-muted-foreground">Player status unavailable.</p> : players.length ? players.map(player =>
      <div key={player.id} className="flex items-center justify-between gap-2 text-sm"><span>{player.name}</span>
        {canEdit && (gameSlug === "rimworld" || gameSlug === "rimworld-together") ? <button type="button" disabled={busy} onClick={() => void send({ command: `pbkick ${player.id}` })} className="rounded border border-border px-2 py-1">Kick</button> : null}
      </div>) : <p className="text-xs text-muted-foreground">No players connected.</p>}
    {canEdit ? <>
      <label className="block text-sm">Server action
        <select className="mt-1 block w-full rounded border border-border bg-background p-2" value={selected} onChange={event => { setSelected(event.target.value); setArgument(""); }}>
          <option value="">Choose an action</option>{commands.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      {choice ? <p className="text-xs text-muted-foreground">{choice.description}</p> : <p className="text-xs text-muted-foreground">Choose an action to see what it does.</p>}
      {choice?.input ? <label className="block text-sm">{choice.input.label}<input className="mt-1 block w-full rounded border border-border bg-background p-2" value={argument} maxLength={choice.input.maxLength} placeholder={choice.input.placeholder} onChange={event => setArgument(event.target.value)} /></label> : null}
      <button type="button" disabled={busy || !choice || Boolean(choice.input && !argument.trim())} onClick={() => choice && void send({ presetId: choice.id, argument })} className="rounded bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50">Send action</button>
      <button type="button" className="ml-2 text-xs underline" onClick={() => setAdvanced(!advanced)}>{advanced ? "Hide advanced console" : "Advanced console"}</button>
      {advanced ? <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void send({ command: raw }); setRaw(""); }}><input aria-label="Advanced game command" value={raw} maxLength={200} onChange={event => setRaw(event.target.value)} className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-sm" /><button disabled={busy || !raw.trim()} className="rounded border border-border px-3 py-1 text-sm">Send</button></form> : null}
    </> : null}
    {message ? <pre className="whitespace-pre-wrap break-words text-xs" role="status">{message}</pre> : null}
  </section>;
}
