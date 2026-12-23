"use client";
import { PartyServerRuntime } from "./PartyServerRuntime";
import type { ServerCommandChoice } from "@/lib/serverControl/commandCatalog";

import { useEffect, useState } from "react";
import { RotateCw, TriangleAlert } from "@/components/icons";
import {
  strongestApplyMode,
  type ServerSettingDefinition,
  type ServerSettingValue,
  type ServerSettingValues,
} from "@/lib/serverControl/settings";
import type { ServerControlCapabilities, ServerRuntimeState } from "@/lib/serverControl/adapter";
import type { ControlFeatureSupport } from "@/lib/serverControl/settings";

type SettingsResponse =
  | { supported: false; reason: string; canEdit: false; features: ControlFeatureSupport[] }
  | {
      features: ControlFeatureSupport[];
      supported: true;
      /** "pre-launch" means the room has not been asked for yet. */
      phase: "live" | "pre-launch";
      canEdit: boolean;
      controlKind?: "local" | "vps-agent";
      capabilities: ServerControlCapabilities;
      commands?: ServerCommandChoice[];
      gameSlug: string;
      definitions: ServerSettingDefinition[];
      values: ServerSettingValues;
      status: ServerRuntimeState;
      partySize: number;
    };

/**
 * The party's server, as controls rather than a console.
 *
 * Every control here is generated from the game's declared settings — nothing
 * about Warzone or any other game is written into this component, which is the
 * whole point of the schema. See docs/server-control.md.
 *
 * Nothing renders when the party has no server PlayBound can control. The API
 * still explains why, for the overlay and for admin; a party window is not
 * improved by a paragraph about a server it does not have.
 */
export function PartyServerSettings({ partyId }: { partyId: string }) {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [draft, setDraft] = useState<ServerSettingValues>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /* Bumped after a save, so the panel re-reads the server rather than trusting
     what it just sent — a restart can come back with different values. */
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function read() {
      try {
        const res = await fetch(`/api/parties/${encodeURIComponent(partyId)}/server-settings`);
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as SettingsResponse;
        if (cancelled) return;
        setData(json);
        setDraft(json.supported ? json.values : {});
      } catch {
        /* The party window keeps working without its server panel. */
      }
    }
    void read();
    return () => {
      cancelled = true;
    };
  }, [partyId, reloadKey]);

  /*
   * A game we have assessed and found nothing to control gets one line saying
   * so. A game nobody has assessed gets silence — "not yet" is not worth a
   * paragraph in someone's party window, but "this game plays one map from
   * start to finish" answers the question they were about to ask.
   */
  if (data && !data.supported) {
    const impossible = data.features.filter((f) => f.status === "unavailable");
    if (!impossible.length) return null;
    return (
      <div className="space-y-2 rounded-lg border border-border bg-background p-4">
        <h3 className="text-sm font-semibold">Server</h3>
        <p className="text-xs text-muted-foreground">{data.reason}</p>
        <ul className="space-y-1">
          {impossible.map((f) => (
            <li key={f.feature} className="text-xs text-muted-foreground">
              <span className="font-semibold">{f.label}:</span>{" "}
              {(f as { reason: string }).reason}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (!data?.supported) return null;

  const changed = data.definitions
    .map((d) => d.key)
    .filter((key) => draft[key] !== undefined && draft[key] !== data.values[key]);
  /*
   * The schema says what a setting could cost on this game; the adapter says
   * what it costs here. A local dedicated server delivers everything at spawn,
   * so a "live" setting still restarts the room — and a warning promising
   * nobody is disconnected would be worse than none.
   */
  const preLaunch = data.phase === "pre-launch";
  const schemaMode = strongestApplyMode(data.gameSlug, changed);
  /*
   * Nothing to warn about before the room exists. The cost of a setting is
   * whoever it disconnects, and there is nobody on a server that has not
   * started — so the panel stays quiet rather than threatening a restart of
   * something that is not running.
   */
  const mode = preLaunch ? null : !data.capabilities.liveApply && schemaMode ? "restart" : schemaMode;
  const editable = data.canEdit && (preLaunch || data.status.status !== "unknown");

  async function apply() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const settings: ServerSettingValues = {};
      for (const key of changed) settings[key] = draft[key];
      const res = await fetch(`/api/parties/${encodeURIComponent(partyId)}/server-settings`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ settings }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not change the server");
        return;
      }
      if (json.rejected?.length) {
        setError(
          json.rejected
            .map((r: { key: string; reason: string }) => `${r.key}: ${r.reason}`)
            .join(", ")
        );
      }
      if (json.status?.status === "failed") {
        setError(json.status.error || "The server did not come back up");
      } else if (json.outcome === "planned") {
        setNotice("Saved. The server starts with these when the party launches.");
      } else if (json.outcome === "restarted") {
        setNotice("Server restarted with the new settings.");
      } else if (json.outcome === "applied-live") {
        setNotice("Applied to the running server. Nobody was disconnected.");
      } else if (json.outcome === "queued") {
        // The server is on the host's PC, so PlayBound cannot reach it — their
        // launcher picks this up. Saying "applied" would be a guess.
        setNotice("Saved. The host's launcher will restart the server shortly.");
      }
      setReloadKey((k) => k + 1);
    } catch {
      setError("Could not reach PlayBound");
    } finally {
      setBusy(false);
    }
  }

  async function restartLocal() {
    if (!data?.supported || data.controlKind !== "local" || !data.canEdit) return;
    if (!window.confirm("Restart the local dedicated server? Everyone on this server will be disconnected.")) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/parties/${encodeURIComponent(partyId)}/server-action`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restart" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not queue restart");
      setNotice("Restart queued for the host launcher. Connected players will be disconnected.");
      setReloadKey((key) => key + 1);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not queue restart"); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-background p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Server</h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {preLaunch
            ? "Not started yet"
            : data.status.status === "running"
              ? data.controlKind === "local" ? `On the host’s PC · port ${data.status.port}` : `${data.status.host}:${data.status.port}`
              : data.status.status === "unknown"
                ? "Status unavailable"
                : data.status.status}
        </span>
      </div>

      <div className="space-y-3">
        {data.definitions.map((def) => (
          <SettingControl
            key={def.key}
            def={def}
            value={draft[def.key] ?? def.default}
            disabled={!editable || busy}
            onChange={(v) => setDraft((d) => ({ ...d, [def.key]: v }))}
          />
        ))}
      </div>

      {/*
        * Said before the click, not after, and specific to what is actually
        * changing. A restart is the expensive one — it is the people in this
        * party who get dropped — so it is the only one that gets a warning
        * icon. "Next round" is information, not a caution.
        */}
      {mode === "restart" ? (
        <p className="flex items-start gap-2 rounded-md bg-secondary/60 p-3 text-xs">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Applying this restarts the server and disconnects everyone on it
            {data.partySize > 1 ? `, including the ${data.partySize} of you in this party` : ""}.
          </span>
        </p>
      ) : mode === "next-round" ? (
        <p className="rounded-md bg-secondary/60 p-3 text-xs">
          Takes effect at the next round. Nobody is disconnected.
        </p>
      ) : null}

      {/*
        * Where else these controls live.
        *
        * The panel is only reachable by leaving the game, which is the one
        * moment a host most wants to change the map. The launcher's overlay
        * shows the same controls over the running game — worth saying once,
        * here, on the games that actually have controls to open.
        */}
      <p className="text-xs text-muted-foreground">
        In game: press <kbd className="rounded border border-border px-1 font-mono">Ctrl</kbd>{" "}
        + <kbd className="rounded border border-border px-1 font-mono">P</kbd>{" "}
        to open these controls in the PlayBound overlay without closing the game. The
        shortcut is changeable in the launcher&rsquo;s settings.
      </p>

      {data.gameSlug === "morrowind" && !preLaunch && data.canEdit ? (
        <>
          <Tes3mpClaimAdmin partyId={partyId} />
          <Tes3mpSetHour partyId={partyId} />
        </>
      ) : null}
      {!preLaunch && data.controlKind === "vps-agent" && data.capabilities.console && data.status.status === "running" ? <PartyServerRuntime partyId={partyId} canEdit={data.canEdit} commands={data.commands || []} gameSlug={data.gameSlug} /> : null}

      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {notice ? <p className="text-xs text-muted-foreground">{notice}</p> : null}

      {data.controlKind === "local" && data.canEdit && data.capabilities.restart ? (
        <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || data.status.status !== "running"} onClick={() => void restartLocal()}
          className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm font-semibold disabled:opacity-60">
          Restart local server
        </button><button type="button" disabled={busy || changed.length > 0} onClick={() => setReloadKey((key) => key + 1)}
          className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm disabled:opacity-60">Refresh status</button></div>
      ) : null}

      {data.canEdit ? (
        <button
          type="button"
          disabled={!editable || busy || changed.length === 0}
          onClick={() => void apply()}
          className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? <RotateCw className="size-3.5 animate-spin" /> : null}
          {busy
            ? preLaunch
              ? "Saving…"
              : mode === "restart"
                ? "Restarting…"
                : "Applying…"
            : preLaunch
              ? "Save for launch"
              : "Apply changes"}
        </button>
      ) : (
        <p className="text-xs text-muted-foreground">Only the party leader can change these.</p>
      )}
    </div>
  );
}

type Tes3mpAccount = { accountName: string; online: boolean; staffRank: number };

function Tes3mpClaimAdmin({ partyId }: { partyId: string }) {
  const [accounts, setAccounts] = useState<Tes3mpAccount[]>([]);
  const [adminAccount, setAdminAccount] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function read() {
      try {
        const res = await fetch(`/api/parties/${encodeURIComponent(partyId)}/tes3mp-claim-admin`);
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error || "Could not load TES3MP accounts");
          return;
        }
        setAccounts(Array.isArray(json.accounts) ? json.accounts : []);
        setAdminAccount(json.adminAccount || null);
        if (Array.isArray(json.accounts) && json.accounts.length === 1) {
          setSelected(json.accounts[0].accountName);
        }
      } catch {
        if (!cancelled) setError("Could not reach PlayBound");
      }
    }
    void read();
    return () => {
      cancelled = true;
    };
  }, [partyId, reloadKey]);

  async function claim() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/parties/${encodeURIComponent(partyId)}/tes3mp-claim-admin`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountName: selected || null }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not claim admin");
        if (Array.isArray(json.accounts)) setAccounts(json.accounts);
        return;
      }
      setNotice(`TES3MP admin linked to ${json.accountName}.`);
      setAdminAccount(json.adminAccount || json.accountName || null);
      setReloadKey((k) => k + 1);
    } catch {
      setError("Could not reach PlayBound");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-md border border-border bg-secondary/40 p-3">
      <p className="text-xs font-semibold">TES3MP admin</p>
      {adminAccount ? (
        <p className="text-xs text-muted-foreground">
          Linked to <span className="font-semibold text-foreground">{adminAccount}</span>
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Log into the server in TES3MP first, then claim admin for your account.
          </p>
          {accounts.length ? (
            <select
              value={selected}
              disabled={busy}
              onChange={(e) => setSelected(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm disabled:opacity-60"
            >
              {accounts.map((a) => (
                <option key={a.accountName} value={a.accountName}>
                  {a.accountName}
                  {a.online ? " (online)" : ""}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-muted-foreground">No accounts yet — finish login in TES3MP.</p>
          )}
          <button
            type="button"
            disabled={busy || !accounts.length}
            onClick={() => void claim()}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? <RotateCw className="size-3.5 animate-spin" /> : null}
            {busy ? "Claiming…" : "Claim admin"}
          </button>
        </>
      )}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {notice ? <p className="text-xs text-muted-foreground">{notice}</p> : null}
    </div>
  );
}

function Tes3mpSetHour({ partyId }: { partyId: string }) {
  const [hour, setHour] = useState(12);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function apply() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/parties/${encodeURIComponent(partyId)}/tes3mp-set-hour`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hour }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not set hour");
        return;
      }
      setNotice(`Time of day set to hour ${json.hour} (same as /sethour ${json.hour}).`);
    } catch {
      setError("Could not reach PlayBound");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-md border border-border bg-secondary/40 p-3">
      <p className="text-xs font-semibold">Time of day</p>
      <p className="text-xs text-muted-foreground">
        Sets the hour for everyone — same as the admin chat command{" "}
        <code className="rounded border border-border px-1 font-mono text-[0.7rem]">/sethour</code>.
      </p>
      <label className="block space-y-1.5">
        <span className="text-xs font-semibold">Hour (0–23)</span>
        <select
          value={hour}
          disabled={busy}
          onChange={(e) => setHour(Number(e.target.value))}
          className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm disabled:opacity-60"
        >
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {h === 0
                ? "0 — midnight"
                : h === 6
                  ? "6 — dawn"
                  : h === 12
                    ? "12 — noon"
                    : h === 18
                      ? "18 — dusk"
                      : String(h)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => void apply()}
        className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? <RotateCw className="size-3.5 animate-spin" /> : null}
        {busy ? "Setting…" : "Set hour"}
      </button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {notice ? <p className="text-xs text-muted-foreground">{notice}</p> : null}
    </div>
  );
}

export function SettingControl({
  def,
  value,
  disabled,
  onChange,
}: {
  def: ServerSettingDefinition;
  value: ServerSettingValue;
  disabled: boolean;
  onChange: (value: ServerSettingValue) => void;
}) {
  const label = (
    <span className="text-xs font-semibold">
      {def.label}
      {def.help ? (
        <span className="ml-2 font-normal text-muted-foreground">{def.help}</span>
      ) : null}
    </span>
  );
  const field = "h-9 w-full rounded-md border border-border bg-background px-3 text-sm disabled:opacity-60";

  if (def.type === "boolean") {
    return (
      <label className="flex items-center justify-between gap-3">
        {label}
        <input
          type="checkbox"
          checked={Boolean(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="size-4"
        />
      </label>
    );
  }

  if (def.type === "enum") {
    return (
      <label className="block space-y-1.5">
        {label}
        <select
          value={String(value)}
          disabled={disabled}
          onChange={(e) => {
            const picked = def.options.find((o) => String(o.value) === e.target.value);
            if (picked) onChange(picked.value);
          }}
          className={field}
        >
          {def.options.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (def.type === "number") {
    return (
      <label className="block space-y-1.5">
        {label}
        <input
          type="number"
            step={def.key.startsWith("difficulty.") ? "any" : undefined}
          value={Number(value)}
          min={def.min}
          max={def.max}
          disabled={disabled}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isFinite(next)) onChange(next);
          }}
          className={field}
        />
      </label>
    );
  }

  return (
    <label className="block space-y-1.5">
      {label}
      <input
        type="text"
        value={String(value)}
        maxLength={def.maxLength}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={field}
      />
    </label>
  );
}
