"use client";

import { CommunityPlayersCard, type Population } from "./CommunityPlayersCard";
import { ConnectManager } from "./ConnectManager";
import { useRef, useCallback, useEffect, useState } from "react";
import { serverBots } from "@/lib/communityHosting/bots";
import type { HostingSettings } from "@/lib/communityHosting/settings";
import type { ProfileSettings } from "@/lib/communityHosting/profileSettings";
import InstallationUpdates from "./InstallationUpdates";
import { AlertTriangle } from "@/components/icons";

type Profile = ProfileSettings & { slotCap?: number | null; slotOptions?: number[]; defaultSlots?: number; removalOnly?: boolean; waitingFor?: string | null; key: string; gameSlug: string; editionSlug?: string | null; recipeSlug?: string | null; sampleCount?: number; envelope?: { cpuCores?: number; ramBytes?: number; measuredThroughPlayers?: number }; lastSampleAt?: string | null };
type Server = { _id: string; name: string; gameSlug: string; editionSlug?: string | null; desiredState: string; runtimeState: string; playerCount?: number | null; maxPlayers?: number | null; bots?: number | null; playerCountCheckedAt?: string | null; decisionReason?: string | null; resources?: { available: boolean; cpuCores?: number | null; rssBytes?: number }; reservedEnvelope?: { cpuCores: number; ramBytes: number } | null };
type Reservation = { sourceKey: string; profileKey: string; state: string; warmupAt: string };


type Data = {
  population?: Population;
  asOf: string;
  config: HostingSettings;
  profiles: Profile[];
  servers: Server[];
  reservations: Reservation[];
  titles?: Record<string, string>;
  editionNames?: Record<string, string>;
  metrics: { cpu?: { usagePercent?: number | null }; memory?: { freeBytes?: number }; collectedAt?: string } | null;
  agent: { ok: boolean; error?: string };
  budgetUsage?: { cpuCores: number; ramBytes: number };
};

const GIB = 1024 ** 3;

function usageLabel(p: Profile): string {
  if ((p.sampleCount || 0) < 3) return `calibrating · ${p.sampleCount || 0}/3 settled samples`;
  const cores = p.envelope?.cpuCores || 0;
  const gb = (p.envelope?.ramBytes || 0) / GIB;
  if (!cores && !gb) return "not measured";
  return `${cores.toFixed(2)} cores · ${gb.toFixed(2)} GB`;
}

async function saveProfile(p: Profile, change: Partial<ProfileSettings>) {
  const next: ProfileSettings = {
    verification: p.verification === "verified" || p.verification === "blocked" ? p.verification : "testing", blockedReason: p.blockedReason || null,
    queryKind: p.queryKind, queryVerified: p.queryVerified, joinVerified: p.joinVerified,
    enabled: p.enabled, rotationEligible: p.rotationEligible, weight: p.weight ?? 1,
    minimumOnlineMinutes: p.minimumOnlineMinutes ?? null, idleMinutes: p.idleMinutes ?? null,
    cooldownMinutes: p.cooldownMinutes ?? null, ...change,
  };
  const response = await fetch(`/api/admin/connect/game-servers/community-hosting/profile/${encodeURIComponent(p.key)}`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(change.enabled === undefined ? change : next.enabled ? next : { enabled: false }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Could not save");
}

/** Each edition can enter or leave rotation independently. */
function ProfileRow({ profile, label, game, onSaved }: { profile: Profile; label: string; game: string; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [draftSlots, setDraftSlots] = useState<number | null | undefined>();
  const saved = profile.maxPlayersOverride ?? null;
  const selected = draftSlots === undefined ? saved : draftSlots;
  const slots = selected == null ? null : profile.slotOptions?.filter(size => size <= selected).at(-1) ?? null;
  const fixedSlots = profile.slotOptions?.length === 1 ? profile.slotOptions[0] : null;
  const dirty = slots !== saved;
  async function save(change: Partial<ProfileSettings>) {
    setBusy(true); setStatus("Saving…");
    try {
      await saveProfile(profile, change);
      await onSaved();
      setDraftSlots(undefined);
      setStatus("");
    }
    catch (error) { setStatus(error instanceof Error ? error.message : "Could not save"); }
    finally { setBusy(false); }
  }
  const bots = serverBots(profile.recipeSlug || profile.gameSlug);
  const isEdition = Boolean(profile.editionSlug);
  const waiting = !profile.enabled && profile.waitingFor === "Waiting for VPS readiness";
  const action = profile.enabled ? "Remove from rotation" : "Add to rotation";
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 border-t border-border/60 py-3 ${isEdition ? "pl-3" : ""}`}>
      <div className="min-w-0 flex-1 basis-36">
        <p className="font-medium">{label}</p>
        {bots.kind === "fill" && <p className="text-xs text-blue-500" title={bots.detail}>Bot fill supported</p>}
        {bots.kind === "mode" && <p className="text-xs text-muted-foreground">{bots.detail}</p>}
        <p className="text-xs text-muted-foreground">{profile.removalOnly ? "No longer eligible for automatic hosting" : profile.waitingFor || usageLabel(profile)}</p>
      </div>
      {profile.slotCap == null && profile.defaultSlots != null && !profile.removalOnly && !waiting &&
        <div className="grid gap-1 text-xs text-muted-foreground">
          <span>Default ({profile.defaultSlots}) · Game max unknown</span>
          <a className="font-medium text-primary underline" href={`/admin/games/${encodeURIComponent(profile.gameSlug)}/edit`}>Set max players</a>
        </div>}
      {profile.slotCap != null && !profile.removalOnly && !waiting && <div className="flex flex-wrap items-end gap-2">
        {fixedSlots != null ? (
          <span className="text-xs text-muted-foreground">{fixedSlots} slots · Fixed by the game</span>
        ) : <label className="grid gap-1 text-xs font-medium text-muted-foreground">Max slots · up to {profile.slotCap}
          <select aria-label={`Max slots · ${game} · ${label}`} disabled={busy} value={slots ?? ""}
            className="h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground disabled:opacity-50"
            onChange={e => setDraftSlots(e.target.value === "" ? null : Number(e.target.value))}>
            <option value="">Default ({profile.defaultSlots})</option>
            {profile.slotOptions?.map(size => <option key={size} value={size}>{size}{size === profile.slotCap ? " (max)" : ""}</option>)}
          </select>
        </label>}
        {profile.enabled && dirty && <button type="button" disabled={busy}
          className="h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          onClick={() => void save({ maxPlayersOverride: slots })}>{fixedSlots != null ? "Clear old override" : "Save slots"}</button>}
      </div>}
      <button type="button" disabled={busy || waiting} onClick={() => void save(profile.enabled
        ? { enabled: false }
        : { enabled: true, rotationEligible: true, ...(profile.slotCap != null ? { maxPlayersOverride: slots } : {}) })}
        aria-label={(waiting ? "VPS not ready" : action) + " · " + game + " · " + label}
        className={`rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50 ${profile.enabled ? "border-red-400/40 text-red-300 hover:bg-red-500/10" : "border-primary/50 hover:bg-primary/15"}`}>
        {busy ? "Saving…" : waiting ? "VPS not ready" : action}
      </button>
      {status && !busy && <p className="w-full text-sm text-red-300" role="alert">{status}</p>}
    </div>
  );
}

/** Games as cards with their editions underneath, like the nightly planner. */
function ProfileChecklist({ profiles, titles, editionNames, onSaved }: { profiles: Profile[]; titles: Record<string, string>; editionNames: Record<string, string>; onSaved: () => Promise<void> }) {
  const bySlug = new Map<string, Profile[]>();
  for (const p of profiles) bySlug.set(p.gameSlug, [...(bySlug.get(p.gameSlug) || []), p]);
  const games = [...bySlug.entries()].sort(([a], [b]) => (titles[a] || a).localeCompare(titles[b] || b));
  if (!games.length) return <p className="text-sm text-muted-foreground">No games in this selection. Try another list or clear your search.</p>;
  return <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
    {games.map(([slug, rows]) => {
      return (
        <div key={slug} className="rounded-lg border border-border p-3 text-sm">
          <div className="flex items-center justify-between gap-1">
            <p className="font-medium">{titles[slug] || slug}</p>
          </div>
          {[...rows].sort((a, b) => {
            const aEd = a.editionSlug ? 1 : 0;
            const bEd = b.editionSlug ? 1 : 0;
            if (aEd !== bEd) return aEd - bEd;
            const aLabel = a.editionSlug ? editionNames[`${slug}:${a.editionSlug}`] || a.editionSlug : "Base game";
            const bLabel = b.editionSlug ? editionNames[`${slug}:${b.editionSlug}`] || b.editionSlug : "Base game";
            return aLabel.localeCompare(bLabel);
          }).map((p) =>
            <ProfileRow game={titles[slug] || slug} key={p.key} profile={p} label={p.editionSlug ? editionNames[`${slug}:${p.editionSlug}`] || p.editionSlug : "Base game"} onSaved={onSaved} />)}
        </div>
      );
    })}
  </div>;
}

export function CommunityHostingPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [draft, setConfig] = useState<HostingSettings | null>(null);
  const config = draft ?? data?.config;
  const [tab, setTab] = useState("Overview");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const timer = setTimeout(() => { if(params.has("game")) setTab("Game tests"); }, 0);
    return () => clearTimeout(timer);
  }, []);
  const [pending, setPending] = useState("");
  const [loadError, setLoadError] = useState("");
  const request = useRef(0);
  const [rotationList, setRotationList] = useState("In rotation");
  const listFor = (p: Profile) => p.enabled ? "In rotation" : p.waitingFor === "Waiting for VPS readiness" ? "Waiting for VPS" : "Available to add";
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const load = useCallback(async () => {
    const id = ++request.current;
    const response = await fetch("/api/admin/connect/game-servers/community-hosting", { cache: "no-store", signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error("Could not load Community Hosting settings");
    const next = await response.json() as Data;
    if (id !== request.current) return;
    setData(next);
    setLoadError("");
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load().catch((error) => setLoadError(error.message)), 0);
    const refresh = setInterval(() => void load().catch((error) => setLoadError(error.message)), 60_000);
    return () => { clearTimeout(timer); clearInterval(refresh); };
  }, [load]);

  async function recalibrate() {
    setCalibrating(true); setMessage("Archiving previous resource estimates…");
    const call = async (body: object) => {
      const response = await fetch("/api/admin/connect/game-servers/community-hosting/calibration", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not recalibrate");
      return result;
    };
    try {
      const reset = await call({ action: "reset", requestId: crypto.randomUUID() });
      await load();
      for (let i = 0; i < 3; i++) {
        setMessage(`Previous estimates archived for ${reset.profiles} profiles. Sampling running servers ${i + 1}/3…`);
        await new Promise((resolve) => setTimeout(resolve, 11_000));
        await call({ action: "sample" });
      }
      await load();
      setMessage(`Reset ${reset.profiles} profiles and removed ${reset.removedSamples || 0} obsolete readings. Running servers were sampled; other games calibrate as they run. After three initial readings, sampling is limited to once per day. No game servers were changed by this action.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not recalibrate"); }
    finally { setCalibrating(false); }
  }

  function section<K extends keyof HostingSettings>(key: K, value: HostingSettings[K]) {
    setMessage("");
    setConfig((prev) => { const current = prev ?? data?.config; return current ? { ...current, [key]: value } : null; });
  }
  function field<K extends "safety" | "budget" | "monitoring" | "rotation" | "node">(group: K, key: keyof HostingSettings[K], value: number | string | boolean) {
    setMessage("");
    setConfig((prev) => { const current = prev ?? data?.config; return current ? { ...current, [group]: { ...current[group], [key]: value } } : null; });
  }
  function numberField(label: string, group: "safety" | "budget" | "monitoring" | "rotation", key: string, opts?: { unit?: string; gb?: boolean; step?: number; help?: string }) {
    if (!config) return null;
    const raw = (config[group] as unknown as Record<string, number>)[key];
    return <label key={`${group}.${key}`} className="block text-sm">
      <span className="flex items-center justify-between gap-2">
        <span>{label}</span>
        <span className="flex items-center gap-1"><input className="w-24 rounded border bg-background px-2 py-1 text-right" type="number" min="0" step={opts?.step ?? 1} value={opts?.gb ? Number((raw / GIB).toFixed(2)) : raw} onChange={(e) => field(group, key as never, opts?.gb ? Math.round(Number(e.target.value) * GIB) : Number(e.target.value))} />{opts?.unit || ""}</span>
      </span>
      {opts?.help ? <span className="mt-0.5 block text-xs text-muted-foreground">{opts.help}</span> : null}
    </label>;
  }

  /*
   * CPU/RAM warning and critical colours follow the safety maximums rather
   * than being separate decisions: critical = the maximum automatic hosting
   * may reach, warning = 10 points below. Disk has no maximum here, so its
   * two thresholds stay editable under Advanced.
   */
  function withDerivedMonitoring(c: HostingSettings): HostingSettings {
    return {
      ...c,
      monitoring: {
        ...c.monitoring,
        cpuCriticalPercent: c.safety.maxCpuPercent,
        cpuWarningPercent: Math.max(1, c.safety.maxCpuPercent - 10),
        ramCriticalPercent: c.safety.maxRamPercent,
        ramWarningPercent: Math.max(1, c.safety.maxRamPercent - 10),
      },
    };
  }

  async function save() {
    if (!config) return;
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/admin/connect/game-servers/community-hosting", {
        method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(withDerivedMonitoring(config)),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not save hosting settings");
      request.current++; setData(current => current && ({ ...current, config: body.config })); setConfig(null); setMessage("Hosting settings saved; the next reconciliation will use them.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save hosting settings"); }
    finally { setSaving(false); }
  }

  async function serverAction(server: Server, action: "start" | "stop" | "restart") {
    const force = action !== "start" && (server.playerCount === null || (server.playerCount ?? 0) > 0);
    if (force && !window.confirm(`${server.name}: the player count is ${server.playerCount === null ? "unknown" : server.playerCount}. ${action} may disconnect players. Continue?`)) return;
    setPending(server._id);
    setMessage("Sending " + action + "…");
    try {
      const response = await fetch(`/api/admin/connect/game-servers/community-hosting/${encodeURIComponent(server._id)}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, force }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || `Could not ${action} server`);
      setMessage(`${server.name}: ${body.state?.status || action}`);
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : `Could not ${action} server`); }
    finally { setPending(""); }
  }

  const occupancy = Object.fromEntries((data?.servers ?? []).map(s => [s._id, { players: s.playerCount ?? null, maxPlayers: s.maxPlayers ?? null, bots: s.bots }]));
  const overview = tab === "Overview";
  return <div className="min-w-0 space-y-4 [&_button:enabled]:cursor-pointer [&_button:disabled]:cursor-not-allowed [&_input[type=checkbox]]:size-4 [&_input[type=checkbox]]:accent-primary">
    <nav aria-label="Server tools" className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
      {["Overview", "Game tests", "Community servers", "Game rotation", "Updates", "Settings"].map(name =>
        <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}
          className="rounded-lg px-4 py-2.5 text-sm font-medium hover:bg-secondary aria-pressed:bg-primary aria-pressed:text-primary-foreground">
          {name}{name === "Settings" && draft ? " • Unsaved" : ""}
        </button>)}
    </nav>
    {loadError && <div role="alert">{loadError} <button className="underline" onClick={() => void load().catch(e => setLoadError(e.message))}>Retry</button></div>}
    {overview && <div className="grid gap-3 lg:grid-cols-2">
      <CommunityPlayersCard population={data?.population} />
      <div className="rounded-xl border bg-card p-4 text-sm">
        <h2 className="mb-3 text-lg font-semibold">{data?.config.node.regionLabel || "Game host"}</h2>
        <p>Agent · {data ? data.agent.ok ? "Connected" : data.agent.error || "Unavailable" : "Checking…"}</p>
        <p>Automatic hosting · {data ? data.config.enabled ? "Enabled" : "Off" : "Checking…"}</p>
        <p>Games and editions enabled · {data?.profiles.filter(p => p.enabled).length ?? "—"}</p>
      </div>
    </div>}
    <div hidden={!overview && tab !== "Game tests"}>
      <ConnectManager games={tab === "Game tests"} occupancy={occupancy} refreshHosting={() => load().catch(e => setLoadError(e.message))} />
    </div>
    {tab === "Updates" && <InstallationUpdates />}
    {!overview && tab !== "Game tests" && tab !== "Updates" && <section className="space-y-4 rounded-xl border bg-card p-4">
    {!data && !loadError && <p role="status">Loading hosting details…</p>}
    {tab === "Settings" && config && <fieldset disabled={saving} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={config.enabled} onChange={(e) => section("enabled", e.target.checked)} />Enable automatic hosting</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={config.node.enabled} onChange={(e) => field("node", "enabled", e.target.checked)} />Node enabled</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={config.node.draining} onChange={(e) => field("node", "draining", e.target.checked)} />Drain node</label>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-3"><h3 className="font-semibold">VPS safety limits</h3>
          <label className="flex items-center justify-between gap-2 text-sm">Region label <input className="w-36 rounded border bg-background px-2 py-1" value={config.node.regionLabel} onChange={(e) => field("node", "regionLabel", e.target.value)} /></label>
          <label className="flex items-center justify-between gap-2 text-sm">Default max slots per server <input className="w-24 rounded border bg-background px-2 py-1 text-right" type="number" min="2" max="64" step="1" value={config.maxPlayersPerServer ?? 16} onChange={(e) => section("maxPlayersPerServer", Number(e.target.value))} /></label>
          <label className="flex items-center justify-between gap-2 text-sm">Bot fill <span className="flex items-center gap-1"><input className="w-20 rounded border bg-background px-2 py-1 text-right" type="number" min="0" max="100" step="5" value={config.botFillPercent ?? 50} onChange={(e) => section("botFillPercent", Number(e.target.value))} />%</span></label>
          {(config.botFillPercent ?? 0) === 0 ? (
            <div className="flex items-center justify-between gap-2 text-xs text-amber-500">
              <span><AlertTriangle className="mr-1 inline-block size-4 align-[-0.2em]" />Bot fill is set to 0% (bots disabled).</span>
              <button type="button" onClick={() => section("botFillPercent", 50)} className="underline hover:text-amber-400 font-medium">Set to 50%</button>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">Target share of slots for games marked “Bot fill supported” in Game rotation. Set 0 to disable. One place stays open for a player. Some maps and modes require a human to join first.</p>
          <p className="text-xs text-muted-foreground">Applied to managed games with a configurable slot limit. Empty rooms restart automatically to adopt a change; occupied rooms wait until they are empty. Games with a smaller built-in limit keep it, and games without a slot setting keep their own limit.</p>
          {numberField("Maximum CPU", "safety", "maxCpuPercent", { unit: "%", help: "Don't start an automatic server if the VPS would go above this. Also the red line on the monitoring display (yellow is 10 below)." })}
          {numberField("Maximum RAM", "safety", "maxRamPercent", { unit: "%", help: "Same rule for memory." })}
        </div>
        <div className="space-y-3"><h3 className="font-semibold">Automatic-hosting budget</h3>
          {numberField("CPU", "budget", "cpuCores", { unit: "cores", step: 0.25, help: "Total CPU all automatic servers together may use." })}
          {numberField("RAM", "budget", "ramBytes", { unit: "GB", gb: true, step: 0.25, help: "Total memory all automatic servers together may use." })}
          <p className="text-xs text-muted-foreground">Reserved now: {data?.budgetUsage?.cpuCores.toFixed(2) ?? "—"} / {config.budget.cpuCores.toFixed(2)} cores · {data?.budgetUsage ? (data.budgetUsage.ramBytes / GIB).toFixed(2) : "—"} / {(config.budget.ramBytes / GIB).toFixed(2)} GB. Empty servers use observed idle usage with headroom; occupied or unknown servers keep their full reservation.</p>
        </div>
        <div className="space-y-3 sm:col-span-2"><h3 className="font-semibold">Rotation</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {numberField("Minimum online", "rotation", "minimumOnlineMinutes", { unit: "min", help: "A started server stays up at least this long." })}
            {numberField("Idle before rotation", "rotation", "idleMinutes", { unit: "min", help: "Empty this long, it can be swapped for another game." })}
            {numberField("Cooldown", "rotation", "cooldownMinutes", { unit: "min", help: "Wait before the same game rotates in again." })}
          </div>
        </div>
      </div>
      <details className="rounded-lg border border-border px-3 py-2 text-sm">
        <summary className="cursor-pointer font-semibold">Advanced</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {numberField("Minimum free RAM", "safety", "minFreeRamBytes", { unit: "GB", gb: true, step: 0.25, help: "Always leave at least this much memory free." })}
          {numberField("Metrics freshness", "safety", "maxMetricsAgeSeconds", { unit: "sec", help: "Refuse to start servers if the VPS reading is older than this. Keep at 900 to match the 15-minute check." })}
          {numberField("Disk warning", "monitoring", "diskWarningPercent", { unit: "%" })}
          {numberField("Disk critical", "monitoring", "diskCriticalPercent", { unit: "%" })}
        </div>
      </details>
      <p className="text-xs text-muted-foreground">Current VPS: CPU {data?.metrics?.cpu?.usagePercent ?? "unknown"}% · free RAM {data?.metrics?.memory?.freeBytes ? (data.metrics.memory.freeBytes / GIB).toFixed(1) : "unknown"} GB · metrics {data?.metrics?.collectedAt || "unavailable"}. Agent: {data?.agent.ok ? "reachable" : data?.agent.error || "unavailable"}.</p>
      <button type="button" disabled={saving} onClick={save} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Saving…" : "Save hosting settings"}</button>
      {draft && <button className="ml-3 text-sm underline" onClick={() => setConfig(null)}>Discard changes</button>}
    </fieldset>}
    {tab !== "Community servers" && message && <p role="status" className="sticky top-2 z-10 rounded-lg border bg-secondary p-3 text-sm">{message}</p>}
    {tab === "Game rotation" && data && <div>
      <h3 className="text-lg font-semibold">Game rotation</h3>
      <p className="mt-1 text-sm text-muted-foreground">Set max slots for each base game or edition where supported. Adjustable servers default to the largest supported size at or below the global setting. Fixed-size games always use their required size. Changes apply at the next hosting check when the server is empty and unreserved.</p>
      <p className="mt-1 text-xs text-muted-foreground">Removing a game prevents future automatic starts. To stop a running server, use Community servers.</p>
      <div className="my-3 flex flex-wrap gap-2">
        {["In rotation", "Available to add", "Waiting for VPS"].map(active => (
          <button key={String(active)} type="button" aria-pressed={rotationList === active} onClick={() => setRotationList(active)}
            className="rounded-lg border px-3 py-2 text-sm font-medium hover:bg-secondary aria-pressed:bg-primary aria-pressed:text-primary-foreground">
            {active} ({data.profiles.filter(p => listFor(p) === active).length})
          </button>
        ))}
      </div>
      <details className="mb-3 text-sm"><summary className="cursor-pointer">Resource estimates and calibration</summary><p className="text-xs text-muted-foreground">Usage includes headroom from settled process measurements after a five-minute warmup. Three samples are required; startup tests and unknown player counts do not establish normal usage. Unobserved player loads remain unverified.</p>
      <button type="button" disabled={calibrating} onClick={() => void recalibrate()} className="my-2 rounded-full border border-border px-3 py-1.5 text-sm disabled:opacity-50">{calibrating ? "Recalibrating…" : "Recalibrate resource estimates"}</button>
      <p className="text-xs text-muted-foreground">Archives previous estimates, removes obsolete readings, and samples existing runtimes. After calibration: at most one reading per game/edition per day, retained for 30 days. Game selections, settings, reservations, and tier limits stay intact.</p>
      </details>
      <input type="search" aria-label="Filter rotation games" placeholder="Find a game or edition…" className="my-3 w-full rounded-lg border bg-background px-3 py-2 text-sm" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="text-sm">{data?.profiles.length ? <ProfileChecklist profiles={data.profiles.filter(p => listFor(p) === rotationList && [p.key, data.titles?.[p.gameSlug], data.editionNames?.[p.key]].join(" ").toLowerCase().includes(query.trim().toLowerCase()))} titles={data.titles || {}} editionNames={data.editionNames || {}} onSaved={load} /> : <p className="text-muted-foreground">No published catalog games with ready dedicated-server files yet.</p>}</div>
    </div>}
    {tab === "Community servers" && data && <>
    <div><h3 className="font-semibold">Community servers</h3><div className="mt-2 space-y-1 text-sm">{data?.servers.length ? data.servers.map((s) => {
      const botsLabel = s.bots ? ` (${s.bots} bot${s.bots === 1 ? "" : "s"})` : "";
      return <div key={s._id} className="grid items-center gap-3 border-b border-border py-4 lg:grid-cols-[1fr_1.4fr_auto]"><span>{s.name} · {data?.titles?.[s.gameSlug] || s.gameSlug}{s.editionSlug ? ` (${data?.editionNames?.[`${s.gameSlug}:${s.editionSlug}`] || s.editionSlug})` : ""}</span><span>{s.runtimeState} · {s.playerCount == null || !s.playerCountCheckedAt || new Date(data.asOf).getTime() - new Date(s.playerCountCheckedAt).getTime() > 30 * 60_000 ? "players unknown" : `${s.playerCount} / ${s.maxPlayers ?? "?"} players${botsLabel}`} · {s.decisionReason || "—"}{s.reservedEnvelope && <span className="block text-xs text-muted-foreground">Reserved: {s.reservedEnvelope.cpuCores.toFixed(2)} cores · {(s.reservedEnvelope.ramBytes / GIB).toFixed(2)} GB. Measured: {s.resources?.available && s.resources.cpuCores != null ? `${s.resources.cpuCores.toFixed(2)} cores · ${((s.resources.rssBytes || 0) / GIB).toFixed(2)} GB` : "unavailable; full allowance held"}.</span>}</span><span className="flex gap-2"><button type="button" disabled={Boolean(pending)} className="rounded-lg border px-3 py-2 hover:bg-secondary disabled:opacity-50" onClick={() => void serverAction(s, "start")}>Start</button><button type="button" disabled={Boolean(pending)} className="rounded-lg border px-3 py-2 hover:bg-secondary disabled:opacity-50" onClick={() => void serverAction(s, "restart")}>Restart</button><button type="button" disabled={Boolean(pending)} className="rounded-lg border px-3 py-2 hover:bg-secondary disabled:opacity-50" onClick={() => void serverAction(s, "stop")}>Stop</button></span></div>;
    }) : <p className="text-muted-foreground">No managed servers.</p>}</div></div>
    <div><h3 className="font-semibold">Upcoming capacity reservations</h3><div className="mt-2 space-y-1 text-sm">{data?.reservations.length ? data.reservations.map((r) => <p key={r.sourceKey}>{r.profileKey} · {r.state} · warmup {new Date(r.warmupAt).toLocaleString()}</p>) : <p className="text-muted-foreground">No reservations.</p>}</div></div>
    {message && <p role="status" className="sticky bottom-3 rounded-lg border bg-secondary p-3 text-sm">{message}</p>}
    </>}
  </section>}
  </div>;
}
