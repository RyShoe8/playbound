"use client";

import { NetworkPanel } from "./NetworkPanel";
import {SelfHostedGrants} from "./SelfHostedGrants";
import { useCallback, useEffect, useState } from "react";
import type { PublicHostingGame } from "@/lib/dedicatedHosting/publicTier";
import { serverChoiceCount } from "@/lib/dedicatedHosting/publicLineup";
import {PlannerSizing} from "./PlannerSizing";
import { HostingSupport } from "@/components/hosting/HostingSupport";
import { PENDING_DEDICATED_GAMES, isPendingDedicatedProfile, rentalProfileAllowed } from "@/lib/dedicatedHosting/pendingGames";

type TierGame = {
  profileKey: string;
  enabled: boolean;
  newServerCreationEnabled: boolean;
  existingServerStartEnabled: boolean;
  supportedRegions: string[];
  allowedMods: string[];
  adminNote?: string | null;
};
type Pkg = { slots: number; priceCents: number; currency: string; enabled: boolean; order: number; stripePriceId: string | null };
type Tier = {
  key: "basic" | "pro" | "extreme";
  name: string;
  description: string;
  salesEnabled: boolean;
  startsDisabled: boolean;
  resourceClass: { key: string; slotsPerUnit: number; memoryMbPerUnit: number; cpuPerUnit: number; storageGbPerUnit: number };
  minAllocation: number;
  allocationIncrement: number;
  maxSlotsSold: number;
  maxSavedServers: number;
  backupRetention: number;
  paymentGraceHours: number;
  cancellationRetentionDays: number;
  safetyReservePercent: number;
  regions: Array<{ key: string; label: string; salesEnabled: boolean; latitude?: number | null; longitude?: number | null }>;
  packages: Pkg[];
  games: TierGame[];
};
type ProfileInfo = {
  eligible: boolean;
  key: string;
  title: string;
  editionName: string | null;
  editionSlug: string | null;
  gameSlug: string;
  recipeSlug: string;
  verification: string;
  queryVerified: boolean;
  joinVerified: boolean;
  measuredThroughPlayers: number;
  lastVerifiedAt: string | null;
  capEnforced: boolean;
  samples: number;
  idleTest: { cpuCores: number; ramBytes: number; at: string } | null;
  cpuCores: number;
  ramBytes: number;
  requiredUnits: number;
  requiredSlots: number;
  fit: "unknown" | "safe" | "warning" | "exceeds";
};
type Sub = {
  tier:string; reservedShare?:number|null; monthlyCents?:number|null;
  id: string;
  username: string | null;
  email: string | null;
  regionKey: string;
  slotCapacity: number;
  allocatedSlots: number;
  status: string;
  source: string;
  note: string | null;
  savedServers: number;
  onlineServers: number;
};
type CustomerServer = {
  id: string;
  name: string;
  gameTitle: string;
  owner: string | null;
  slots: number;
  online: boolean;
  runtimeState: string;
  players: number | null;
  visibility: string;
  statusReason: string | null;
};

const TABS = ["Plan", "Games", "Subscriptions", "Customer servers", "Billing", "Support"] as const;
const HOSTING_TIERS = ["basic", "pro", "extreme"] as const;
type HostingTierKey = (typeof HOSTING_TIERS)[number];
type Tab = (typeof TABS)[number];

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const input = "rounded border border-border bg-background px-2 py-1 text-sm";

export function AdminHostingPanel({privateTesting=false,canManage=false}:{privateTesting?:boolean;canManage?:boolean}={}) {
  const [software,setSoftware]=useState(false);
  return <div className="space-y-5">
    <div role="group" aria-label="Hosting product" className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-1.5 sm:max-w-xl">
      {["Arena","Forge & Orbit"].map((label,i)=><button type="button" key={label} aria-pressed={software===Boolean(i)} onClick={()=>setSoftware(Boolean(i))}
        className="min-h-12 rounded-lg px-3 py-2 text-left hover:bg-secondary aria-pressed:bg-primary/15 aria-pressed:ring-1 aria-pressed:ring-primary">
        <span className="block font-semibold">{label}</span><span className="text-sm text-muted-foreground">{i?"Machine licenses":"Hosted slots"}</span>
      </button>)}
    </div>
    <div hidden={software}><ArenaAdmin canManage={canManage} /></div>
    {software && <SelfHostedGrants privateTesting={privateTesting} />}
  </div>;
}

function ArenaAdmin({canManage}:{canManage:boolean}) {
  const [tab, setTab] = useState<Tab>("Plan");
  const [tier, setTier] = useState<Tier | null>(null);
  const [tierCatalogs, setTierCatalogs] = useState<Record<HostingTierKey, { tier: Tier; lineup: PublicHostingGame[]; profiles: ProfileInfo[] }> | null>(null);
  const [selectedCatalogTier, setSelectedCatalogTier] = useState<HostingTierKey>("basic");
  const [selectedPlanTier, setSelectedPlanTier] = useState<HostingTierKey>("basic");
  const [subs, setSubs] = useState<Sub[]>([]);
  const [servers, setServers] = useState<CustomerServer[]>([]);
  const [openSupport, setOpenSupport] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [t, pro, extreme, s, cs, support] = await Promise.all([
      api("/api/admin/hosting/tiers/basic"),
      api("/api/admin/hosting/tiers/pro"),
      api("/api/admin/hosting/tiers/extreme"),
      api("/api/admin/hosting/subscriptions"),
      api("/api/admin/hosting/servers"),
      api("/api/admin/hosting/support?summary=1").catch(() => ({ open: 0 })),
    ]);
    setTier(t.tier);
    setTierCatalogs({ basic: t, pro, extreme });
    setSubs(s.subscriptions);
    setServers(cs.servers);
    setOpenSupport(support.open || 0);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load().catch((e) => setMessage(e.message)), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function savePlanTier(next: Tier) {
    const key = selectedPlanTier;
    if (next.salesEnabled && !tierCatalogs?.[key].tier.salesEnabled &&
        !window.confirm("This opens checkout for this plan to every signed-in visitor. A live Stripe key charges real money. Use a Preview deployment with test keys to test payments. Open sales?")) return;
    setMessage(null);
    try {
      await api(`/api/admin/hosting/tiers/${key}`, { method: "PUT", body: JSON.stringify(next) });
      await load();
      setMessage(next.salesEnabled ? "Saved. Plan checkout is open for the configured Stripe mode." : "Saved. Sales are closed.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed");
    }
  }

  async function saveCatalogTier(next: Tier) {
    setMessage(null);
    try {
      await api(`/api/admin/hosting/tiers/${selectedCatalogTier}`, { method: "PUT", body: JSON.stringify(next) });
      await load();
      setMessage("Subscription game selection saved. Lower-tier games appear on higher plans automatically.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed");
    }
  }

  async function act(work: () => Promise<unknown>, done: string) {
    setMessage(null);
    try {
      await work();
      setMessage(done);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed");
    }
  }

  if (!tier) return <p className="text-sm text-muted-foreground">{message || "Loading Arena…"} {message && <button className="underline" onClick={()=>void load().then(()=>setMessage(null)).catch(e=>setMessage(e.message))}>Retry</button>}</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-3 py-1.5 text-sm ${tab === t ? "bg-primary text-primary-foreground" : "border border-border hover:bg-secondary"}`}
          >
            {t}{t === "Support" && openSupport > 0 ? ` (${openSupport})` : ""}
          </button>
        ))}
      </div>
      {message ? <p className="rounded-lg border border-border bg-secondary/50 p-2 text-sm" role="status">{message}</p> : null}
      {tab === "Plan" && tierCatalogs ? <>
        <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm" onClick={()=>{if(window.confirm("Apply approved pricing, catalog and resource limits for "+selectedPlanTier+", sync Stripe and open capacity-checked sales?"))void act(()=>api("/api/admin/hosting/publish-plan",{method:"POST",body:JSON.stringify({tier:selectedPlanTier,confirm:"publish-rooms-v1"})}),"Plan published. Checkout checks available capacity.")}}>Publish Arena {selectedPlanTier} slot packages</button>
        <div className="flex flex-wrap gap-2" aria-label="Hosting plan tier">
          {HOSTING_TIERS.map((key) => <button key={key} type="button" aria-pressed={selectedPlanTier === key}
            onClick={() => setSelectedPlanTier(key)}
            className={`rounded-lg px-3 py-1.5 text-sm capitalize ${selectedPlanTier === key ? "bg-primary text-primary-foreground" : "border border-border hover:bg-secondary"}`}>{key}</button>)}
        </div>
        <PlanTab key={`${selectedPlanTier}:${JSON.stringify(tierCatalogs[selectedPlanTier].tier)}`}
          tier={tierCatalogs[selectedPlanTier].tier} onSave={savePlanTier}
          onSync={() => act(() => api("/api/admin/hosting/stripe-prices", { method: "POST", body: JSON.stringify({ tier: selectedPlanTier }) }), `${selectedPlanTier[0].toUpperCase()}${selectedPlanTier.slice(1)} Stripe prices synchronized. Check the Billing tab for checkout status.`)} />
      </> : null}
      {tab === "Games" && tierCatalogs ? <>
        <div className="flex flex-wrap gap-2" aria-label="Hosting subscription tier">
          {HOSTING_TIERS.map((key) => <button key={key} type="button" aria-pressed={selectedCatalogTier === key}
            onClick={() => setSelectedCatalogTier(key)}
            className={`rounded-lg px-3 py-1.5 text-sm capitalize ${selectedCatalogTier === key ? "bg-primary text-primary-foreground" : "border border-border hover:bg-secondary"}`}>{key}</button>)}
        </div>
        <GamesTab key={JSON.stringify([selectedCatalogTier, tierCatalogs[selectedCatalogTier].tier.games])} tier={tierCatalogs[selectedCatalogTier].tier}
          tierKey={selectedCatalogTier} lineup={tierCatalogs[selectedCatalogTier].lineup} profiles={tierCatalogs[selectedCatalogTier].profiles} onSave={saveCatalogTier}
          inheritedFrom={new Map([
            ...(selectedCatalogTier === "basic" ? [] : tierCatalogs.basic.tier.games.filter((game) => game.enabled).map((game) => [game.profileKey, "Basic"] as const)),
            ...(selectedCatalogTier === "extreme" ? tierCatalogs.pro.tier.games.filter((game) => game.enabled && !tierCatalogs.basic.tier.games.some((basic) => basic.profileKey === game.profileKey && basic.enabled))
              .map((game) => [game.profileKey, "Pro"] as const) : []),
          ])} />
      </> : null}
      {tab === "Customer servers" && <NetworkPanel />}
      {tab === "Subscriptions" && tierCatalogs ? <SubscriptionsTab canManage={canManage} tiers={tierCatalogs} subs={subs} act={act} /> : null}
      {tab === "Customer servers" ? <ServersTab servers={servers} act={act} /> : null}
      {tab === "Billing" ? <BillingTab /> : null}
      {tab === "Support" ? <HostingSupport admin /> : null}
    </div>
  );
}

type BillingStatus = {
  stripeKeyConfigured: boolean;
  stripeMode: "test" | "live" | "unknown" | "missing";
  webhookSecretConfigured: boolean;
  basicSalesEnabled: boolean;
  basicSalesBlockers: string[];
  counts: { active: number; pastDue: number; suspended: number; canceled: number; canceling: number };
  monthlyRevenueCents: number;
  heldCount: number;
  scheduledDowngrades: number;
  pendingUpgrades: Array<{ subscriptionId: string; toSlots: number; at: string }>;
  lastWebhook: { type: string; at: string } | null;
  failures: Array<{ id: string; stripeSubscriptionId: string | null; message: string; checkedAt: string | null }>;
};

function BillingTab() {
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await api("/api/admin/hosting/billing", { cache: "no-store" });
      setStatus(data as BillingStatus);
      setError(null);
      setCheckedAt(new Date());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Billing status unavailable");
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { const timer = setTimeout(() => { void refresh(); }, 0); return () => clearTimeout(timer); }, [refresh]);
  if (!status) return <div className="space-y-2 text-sm">
    <p>{refreshing ? "Loading billing status…" : error || "Billing status unavailable"}</p>
    {!refreshing ? <button type="button" className="text-primary" onClick={() => void refresh()}>Try again</button> : null}
  </div>;
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-3">
      {[
        ["Active", status.counts.active], ["Past due", status.counts.pastDue],
        ["Suspended", status.counts.suspended], ["Canceling", status.counts.canceling],
        ["Capacity holds", status.heldCount], ["Pending upgrades", status.pendingUpgrades.length],
        ["Scheduled downgrades", status.scheduledDowngrades],
        ["Active monthly list price", `$${(status.monthlyRevenueCents / 100).toFixed(2)}`],
      ].map(([label, value]) => <div key={label} className="min-w-32 rounded-xl border border-border bg-card p-3">
        <p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{value}</p>
      </div>)}
    </div>
    <section className="rounded-xl border border-border bg-card p-4 text-sm">
      <h2 className="font-semibold">Stripe connection</h2>
      <p>Secret key: {status.stripeKeyConfigured ? "configured" : "missing"} · Mode: {status.stripeMode} · Webhook signing secret: {status.webhookSecretConfigured ? "configured" : "missing"}</p>
      <p>Last processed webhook: {status.lastWebhook ? `${status.lastWebhook.type} · ${new Date(status.lastWebhook.at).toLocaleString()}` : "none"}</p>
      <p>Basic checkout: {status.basicSalesEnabled ? "open" : "closed"}</p>
      {status.basicSalesBlockers.length ? <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">Before opening sales: {status.basicSalesBlockers.join("; ")}.</p>
        : !status.basicSalesEnabled ? <p className="mt-1 text-xs text-muted-foreground">Ready to open: go to Plan → Basic, turn on Open Basic checkout, then Save plan.</p> : null}
      <p className="mt-1 text-xs text-muted-foreground">Configuration and receipts are local signals; this panel does not claim a live Stripe health check.</p>
      {error ? <p role="alert" className="mt-2 text-xs text-red-500">Refresh failed: {error}</p> : null}
      <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">{refreshing ? "Checking…" : checkedAt ? `Checked ${checkedAt.toLocaleTimeString()}` : "Not checked yet"}</p>
      <button type="button" className="mt-1 text-xs text-primary disabled:opacity-50" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? "Refreshing…" : "Refresh"}</button>
    </section>
    {status.pendingUpgrades.length ? <section className="rounded-xl border border-border bg-card p-4 text-sm">
      <h2 className="font-semibold">Upgrades awaiting Stripe reconciliation</h2>
      <ul className="mt-2 space-y-1">{status.pendingUpgrades.map((hold) => <li key={hold.subscriptionId}>{hold.subscriptionId} → {hold.toSlots} slots · {new Date(hold.at).toLocaleString()}</li>)}</ul>
    </section> : null}
    <section className="rounded-xl border border-border bg-card p-4 text-sm">
      <h2 className="font-semibold">Billing reconciliation failures</h2>
      {status.failures.length ? <ul className="mt-2 space-y-2">{status.failures.map((failure) => <li key={failure.id}>
        <span className="font-mono text-xs">{failure.stripeSubscriptionId || failure.id}</span> · {failure.message}
        {failure.checkedAt ? <span className="block text-xs text-muted-foreground">{new Date(failure.checkedAt).toLocaleString()}</span> : null}
      </li>)}</ul> : <p className="mt-1 text-muted-foreground">No recorded failures.</p>}
    </section>
  </div>;
}

function num(v: string) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function PlanTab({ tier, onSave, onSync }: { tier: Tier; onSave: (t: Tier) => void; onSync: () => void }) {
  const [t, setT] = useState<Tier>(tier);
  const [newRegionKey, setNewRegionKey] = useState("");
  const set = <K extends keyof Tier>(k: K, v: Tier[K]) => setT((prev) => ({ ...prev, [k]: v }));
  const field = (label: string, k: keyof Tier, help?: string) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>
        {label}
        {help ? <span className="block text-xs text-muted-foreground">{help}</span> : null}
      </span>
      <input className={`${input} w-24 text-right`} type="number" value={t[k] as number} onChange={(e) => set(k, num(e.target.value) as never)} />
    </label>
  );
  const pkgs = [...t.packages].sort((a, b) => a.order - b.order);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Plan</h2>
        <label className="block text-sm">
          Name
          <input className={`${input} mt-1 w-full`} value={t.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className="block text-sm">
          Description
          <textarea className={`${input} mt-1 w-full`} rows={3} value={t.description} onChange={(e) => set("description", e.target.value)} />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={t.salesEnabled} onChange={(e) => set("salesEnabled", e.target.checked)} />
          <span><strong>Open {t.name} checkout</strong><span className="block text-xs text-muted-foreground">Requires a webhook signing secret, synced prices, a sales region, and an enabled game. Test payments belong on a Preview deployment with Stripe test keys and a separate test database. Live keys charge real money.</span></span>
        </label>
        <label className="flex items-center gap-2 text-sm text-red-500">
          <input type="checkbox" checked={t.startsDisabled} onChange={(e) => set("startsDisabled", e.target.checked)} /> Emergency: disable all server starts
          (running servers stop on the next reconcile)
        </label>
        {field("Minimum server allocation", "minAllocation", "slots")}
        {field("Maximum slots sold", "maxSlotsSold")}
        {field("Maximum saved servers", "maxSavedServers")}
        {field("Backups kept per server", "backupRetention")}
        {field("Payment grace", "paymentGraceHours", "hours")}
        {field("Data retention after cancel", "cancellationRetentionDays", "days")}
        {field("Safety reserve", "safetyReservePercent", "% not for sale")}
      </section>
      <div className="space-y-6">
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Resource class (internal)</h2>
          <p className="text-xs text-muted-foreground">One unit per this many slots. Customers never see this; it sizes the capacity each subscription reserves.</p>
          {(["slotsPerUnit", "memoryMbPerUnit", "cpuPerUnit", "storageGbPerUnit"] as const).map((k) => (
            <label key={k} className="flex items-center justify-between gap-3 text-sm">
              {{ slotsPerUnit: "Slots per unit", memoryMbPerUnit: "RAM per unit (MB)", cpuPerUnit: "CPU per unit (cores)", storageGbPerUnit: "Storage per unit (GB)" }[k]}
              <input
                className={`${input} w-24 text-right`}
                type="number"
                step={k === "cpuPerUnit" ? 0.05 : 1}
                value={t.resourceClass[k]}
                onChange={(e) => set("resourceClass", { ...t.resourceClass, [k]: num(e.target.value) })}
              />
            </label>
          ))}
        </section>
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Slot packages</h2>
          <p className="text-xs text-muted-foreground">Save changed prices, then sync to Stripe. Existing subscriptions keep their original price. Sync does not open checkout.</p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th>Slots</th><th>Price / month</th><th>On sale</th><th /></tr>
            </thead>
            <tbody>
              {pkgs.map((p, i) => (
                <tr key={i}>
                  <td><input className={`${input} w-16`} type="number" value={p.slots} onChange={(e) => set("packages", pkgs.map((x, j) => (j === i ? { ...x, slots: num(e.target.value) } : x)))} /></td>
                  <td>$<input className={`${input} w-20`} type="number" step="0.01" value={(p.priceCents / 100).toFixed(2)} onChange={(e) => set("packages", pkgs.map((x, j) => (j === i ? { ...x, priceCents: Math.round(num(e.target.value) * 100) } : x)))} /></td>
                  <td><input type="checkbox" checked={p.enabled} onChange={(e) => set("packages", pkgs.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)))} /></td>
                  <td><span className="text-xs text-muted-foreground">{p.stripePriceId ? "Synced" : "Needs sync"}</span> <button type="button" className="text-xs text-red-500" onClick={() => set("packages", pkgs.filter((_, j) => j !== i))}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="text-sm text-primary" onClick={() => set("packages", [...pkgs, { slots: 4, priceCents: 0, currency: "usd", enabled: false, order: pkgs.length, stripePriceId: null }])}>
            + Add package
          </button>
          <button type="button" className="ml-4 text-sm text-primary" onClick={onSync}>Sync saved prices to Stripe</button>
        </section>
        <section className="space-y-2 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Regions</h2>
          {t.regions.map((r, i) => (
            <div key={r.key} className="flex items-center gap-2 text-sm">
              <input className={`${input} w-32`} value={r.label} onChange={(e) => set("regions", t.regions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <code className="text-xs text-muted-foreground">{r.key}</code>
              <label>Lat <input aria-label={`${r.label} latitude`} type="number" min="24" max="50" step="0.01" className={`${input} w-20`} value={r.latitude ?? ""} onChange={(e) => set("regions", t.regions.map((x, j) => j === i ? { ...x, latitude: e.target.value === "" ? null : Number(e.target.value) } : x))} /></label>
              <label>Lon <input aria-label={`${r.label} longitude`} type="number" min="-125" max="-66" step="0.01" className={`${input} w-20`} value={r.longitude ?? ""} onChange={(e) => set("regions", t.regions.map((x, j) => j === i ? { ...x, longitude: e.target.value === "" ? null : Number(e.target.value) } : x))} /></label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={r.salesEnabled} onChange={(e) => set("regions", t.regions.map((x, j) => (j === i ? { ...x, salesEnabled: e.target.checked } : x)))} /> sales</label>
            </div>
          ))}
          <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={(event) => {
            event.preventDefault();
            const key = newRegionKey.trim().toLowerCase();
            if (!/^[a-z0-9-]{2,40}$/.test(key) || t.regions.some((r) => r.key === key)) return;
            set("regions", [...t.regions, { key, label: key.replace(/-/g, " "), salesEnabled: false, latitude: null, longitude: null }]);
            setNewRegionKey("");
          }}>
            <input aria-label="New region key" className={input} placeholder="us-east" value={newRegionKey} onChange={(event) => setNewRegionKey(event.target.value)} />
            <button type="submit" className="text-primary hover:underline">Add region</button>
            <span className="text-xs text-muted-foreground">Set its map coordinates and enable sales after capacity is ready.</span>
          </form>
          {t.regions.map((r) => <CapacityStatus key={t.key+r.key} tier={t.key} regionKey={r.key} />)}
        </section>
        <button type="button" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" onClick={() => onSave({ ...t, packages: pkgs.map((p, i) => ({ ...p, order: i })) })}>
          Save plan
        </button>
      </div>
    </div>
  );
}

function CapacityStatus({ regionKey,tier }: { regionKey: string;tier:string }) {
  const [capacity, setCapacity] = useState<{ availableSlots: number; reason: string | null } | null>(null);
  const refresh = useCallback(() => {
    void api(`/api/admin/hosting/capacity?tier=${tier}&region=${encodeURIComponent(regionKey)}`)
      .then((data) => setCapacity(data))
      .catch(() => setCapacity({ availableSlots: 0, reason: "CAPACITY_UNAVAILABLE" }));
  }, [regionKey,tier]);
  useEffect(() => { const timer = setTimeout(refresh, 0); return () => clearTimeout(timer); }, [refresh]);
  return <div className="flex items-center justify-between gap-2 rounded border border-border p-2 text-xs">
    <span>{regionKey}: {capacity ? capacity.reason ? `Unavailable (${capacity.reason.replaceAll("_", " ").toLowerCase()})` : `${capacity.availableSlots} ${tier} slots available` : "Checking capacity…"}</span>
    <button type="button" className="text-primary" onClick={refresh}>Refresh</button>
  </div>;
}

const FIT_TONE = { safe: "text-emerald-500", warning: "text-amber-500", exceeds: "text-amber-500", unknown: "text-muted-foreground" } as const;

function GamesTab({ tier, tierKey, lineup, profiles, inheritedFrom, onSave }: { tier: Tier; tierKey: HostingTierKey; lineup: PublicHostingGame[]; profiles: ProfileInfo[]; inheritedFrom: Map<string, string>; onSave: (t: Tier) => void }) {
  const [games, setGames] = useState<TierGame[]>(tier.games);
  const byKey = new Map(profiles.map((p) => [p.key, p]));
  const update = (i: number, patch: Partial<TierGame>) => setGames((g) => g.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const available = profiles.filter((p) => p.eligible && rentalProfileAllowed(p.key) && !games.some((g) => g.profileKey === p.key));
  const offered = new Map(lineup.flatMap(game => [
    ...(game.hasBase ? ["base"] : []), ...game.editions,
  ].map(slug => [game.gameSlug + ":" + slug, game] as const)));
  const addProfile = (key: string) => {
    setGames((current) => current.some((game) => game.profileKey === key) ? current : [...current, { profileKey: key, enabled: true, newServerCreationEnabled: false, existingServerStartEnabled: false, supportedRegions: tier.regions.map((r) => r.key), allowedMods: [] }]);
  };
  const rc = tier.resourceClass;
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 className="font-semibold">Subscription Management</h2>
      <PlannerSizing profiles={profiles}/>
      <p className="text-sm font-semibold">{lineup.length} dedicated games � {serverChoiceCount(lineup)} server options in the public {tier.name} {tier.salesEnabled ? "catalog" : "preview"}</p>
      <p className="text-sm text-muted-foreground">Counts reflect the saved plan across package sizes. Changes appear after saving. Party games are listed separately.</p>
      <details className="text-sm">
        <summary className="cursor-pointer text-primary">View public games and editions</summary>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {lineup.map(game => <li key={game.gameSlug}><strong>{game.title}</strong>
            <div className="text-xs text-muted-foreground">{game.options?.map(o => o.name).join(", ")}</div>
          </li>)}
        </ul>
      </details>
      <p className="text-xs text-muted-foreground">
        Basic selections also appear on Pro and Extreme; Pro selections also appear on Extreme. New server creation stays off until you enable it. Removing a game from new servers does not touch existing customer servers; &ldquo;Existing starts&rdquo; controls whether theirs can still start.
        Resource fit compares settled usage including headroom with one tier unit ({rc.cpuPerUnit} CPU / {rc.memoryMbPerUnit} MB). The displayed RAM estimate is not a hard memory limit. Larger games may need several units; a short startup test is not an idle baseline.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-1">Game / edition</th><th>Included</th><th>New servers</th><th>Existing starts</th><th>Slot cap</th><th>Resource fit</th><th />
            </tr>
          </thead>
          <tbody>
            {games.map((g, i) => {
              const p = byKey.get(g.profileKey);
              const sourceTier = inheritedFrom.get(g.profileKey);
              if (isPendingDedicatedProfile(g.profileKey)) {
                const note = PENDING_DEDICATED_GAMES.find((item) => g.profileKey.startsWith(`${item.gameSlug}:`));
                return <tr key={g.profileKey} className="border-t border-border text-sm text-muted-foreground">
                  <td className="py-2 font-mono text-xs">{g.profileKey}</td>
                  <td colSpan={6}>Planned · {note?.requirement}</td>
                </tr>;
              }
              return (
                <tr key={g.profileKey} className="border-t border-border align-top">
                  <td className="py-2 text-xs"><span className="font-medium">{p ? `${p.title}${p.editionName ? ` · ${p.editionName}` : " · Base game"}` : g.profileKey}</span><span className="block font-mono text-[10px] text-muted-foreground">{g.profileKey}</span>{sourceTier ? <span className="block text-primary">Included with {sourceTier}</span> : null}{offered.has(g.profileKey) ? <span className="block text-primary">In public catalog</span> : <span className="block text-muted-foreground">Outside public catalog</span>}{!p?.eligible ? <span className="block text-amber-500">Outside the published, VPS-ready picker</span> : null}</td>
                  <td><input type="checkbox" checked={g.enabled} disabled={Boolean(sourceTier)} onChange={(e) => update(i, { enabled: e.target.checked })} /></td>
                  <td><input type="checkbox" checked={g.newServerCreationEnabled} onChange={(e) => update(i, { newServerCreationEnabled: e.target.checked })} /></td>
                  <td><input type="checkbox" checked={g.existingServerStartEnabled} onChange={(e) => update(i, { existingServerStartEnabled: e.target.checked })} /></td>
                  <td className="text-xs">
                    {!p ? <span className="text-muted-foreground">Unverified</span> : p.capEnforced ? (
                      <span className="text-emerald-500">Enforced</span>
                    ) : (
                      <span className="text-amber-500" title="The game host does not yet enforce a player cap for this recipe, so a server may accept more players than its slots.">
                        Not enforced — players beyond the slot count can join
                      </span>
                    )}
                  </td>
                  <td className={`text-xs ${FIT_TONE[p?.fit || "unknown"]}`}>
                    {p?.fit === "unknown" || !p ? `Calibrating · ${p?.samples || 0}/3 settled samples` : `${p.cpuCores.toFixed(2)} CPU / ${Math.round(p.ramBytes / 1024 / 1024)} MB · ${p.samples} samples`}
                    {p?.idleTest ? <span className="block text-muted-foreground" title={`Last VPS startup snapshot ${new Date(p.idleTest.at).toLocaleString()}; player-load usage can be higher`}>
                      Idle test · {p.idleTest.cpuCores.toFixed(2)} CPU / {Math.round(p.idleTest.ramBytes / 1024 / 1024)} MB RAM
                    </span> : null}
                    {p ? <span className="block text-muted-foreground" title={p.lastVerifiedAt ? `Last verified ${new Date(p.lastVerifiedAt).toLocaleString()}` : "No profile verification date"}>
                      Community: {p.verification} · query {p.queryVerified ? "yes" : "no"} · join {p.joinVerified ? "yes" : "no"} · measured through {p.measuredThroughPlayers} players
                    </span> : null}
                    {p && p.fit !== "unknown" ? <span className="block">Needs {p.requiredUnits} unit{p.requiredUnits === 1 ? "" : "s"} ({p.requiredSlots} slots of resource allowance)</span> : null}
                  </td>
                  <td>{!sourceTier ? <button type="button" className="text-xs text-red-500" onClick={() => setGames((x) => x.filter((_, j) => j !== i))}>Remove</button> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className="font-semibold">Ready games available for {tierKey[0].toUpperCase() + tierKey.slice(1)}</h3>
        <p className="mt-1 text-xs text-muted-foreground">Only published games with ready VPS files appear here. Base games and supported editions are selected separately.</p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {[...new Set(available.map((p) => p.gameSlug))].sort((a, b) =>
            (available.find((p) => p.gameSlug === a)?.title || a).localeCompare(available.find((p) => p.gameSlug === b)?.title || b)
          ).map((slug) => {
            const rows = available.filter((p) => p.gameSlug === slug).sort((a, b) => Number(Boolean(a.editionSlug)) - Number(Boolean(b.editionSlug)));
            return <div key={slug} className="rounded-lg border border-border px-2 py-1.5 text-sm">
              <p className="font-medium">{rows[0]?.title || slug}</p>
              {rows.map((profile) => <button key={profile.key} type="button" onClick={() => addProfile(profile.key)}
                className={`flex w-full items-center gap-2 py-0.5 text-left hover:text-primary ${profile.editionSlug ? "pl-4 text-xs text-muted-foreground" : "text-sm"}`}>
                <span className="text-primary">＋</span>{profile.editionName || "Base game"}
              </button>)}
            </div>;
          })}
        </div>
      </div>
      <button type="button" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" onClick={() => onSave({ ...tier, games: games.map((g) => isPendingDedicatedProfile(g.profileKey) ? { ...g, enabled: false, newServerCreationEnabled: false, existingServerStartEnabled: false } : g) })}>
        Save games
      </button>
    </section>
  );
}

function SubscriptionsTab({ tiers, subs, act,canManage }: { canManage:boolean; tiers: Record<HostingTierKey,{tier:Tier}>; subs: Sub[]; act: (w: () => Promise<unknown>, done: string) => void }) {
  const [user, setUser] = useState("");
  const [nodeCost,setNodeCost]=useState("");
  const [filter,setFilter]=useState("");
  const [plan,setPlan]=useState<HostingTierKey>("basic");
  const tier=tiers[plan].tier;
  const [slots, setSlots] = useState(Math.min(tier.maxSlotsSold,16));
  const results=subs.filter(s=>[s.username,s.email,s.tier].some(v=>v?.toLowerCase().includes(filter.trim().toLowerCase())));
  const [granting,setGranting]=useState(false);
  const [pending,setPending]=useState(false);
  const [region, setRegion] = useState(tier.regions[0]?.key || "");
  const patch = (id: string, body: Record<string, unknown>, done: string) =>
    act(() => api(`/api/admin/hosting/subscriptions/${id}`, { method: "PATCH", body: JSON.stringify(body) }), done);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" className={input+" min-h-10 grow"} aria-label="Search Arena subscriptions" placeholder="Find a customer or plan" value={filter} onChange={e=>setFilter(e.target.value)}/>
        {canManage&&<button type="button" className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground" aria-expanded={granting} onClick={()=>setGranting(!granting)}>{granting?"Close":"Grant Arena slots"}</button>}
      </div>
      {granting && <section className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <p className="w-full text-sm text-muted-foreground">Manual access uses PlayBound hosting capacity. No Stripe charge.</p>
        <label className="text-sm">Plan
          <select className={input+" mt-1 block capitalize"} value={plan} onChange={e=>{
            const next=e.target.value as HostingTierKey, config=tiers[next].tier;
            setPlan(next);setRegion(config.regions[0]?.key||"");
            setSlots(config.packages.find(p=>p.enabled)?.slots||config.minAllocation);
          }}>{HOSTING_TIERS.map(key=><option key={key} value={key}>{key}</option>)}</select>
        </label>
        <label className="text-sm">Username or email<input className={input+" mt-1 block w-56"} value={user} onChange={e=>setUser(e.target.value)} /></label>
        <label className="text-sm">Slots<input className={input+" mt-1 block w-20"} type="number" min={tier.minAllocation} max={tier.maxSlotsSold} step={tier.allocationIncrement} value={slots} onChange={e=>setSlots(num(e.target.value))} /></label>
        <label className="text-sm">Region<select className={input+" mt-1 block"} value={region} onChange={e=>setRegion(e.target.value)}>
          {tier.regions.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
        <button type="button" className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          disabled={pending||!user.trim()||!region||slots<tier.minAllocation||slots>tier.maxSlotsSold||slots%tier.allocationIncrement!==0}
          onClick={async()=>{
           setPending(true);
           try{await act(async()=>{
             await api("/api/admin/hosting/subscriptions",{method:"POST",body:JSON.stringify({user,tier:plan,slotCapacity:slots,regionKey:region})});
             setUser("");setGranting(false);
           },"Arena access granted.")}finally{setPending(false)}
          }}>{pending?"Granting…":"Save grant"}</button>
      </section>}
      <details className="rounded-lg border border-border px-4 py-2"><summary className="cursor-pointer text-sm font-medium">Estimate hardware margin</summary>
        <label className="w-full text-sm">Monthly node cost ($) <input type="number" min="0" className="rounded border border-border bg-background px-3 py-2" value={nodeCost} onChange={e=>setNodeCost(e.target.value)}/></label>
        <p className="w-full text-xs text-muted-foreground">Estimated hardware margin uses the larger reserved CPU or RAM share after safety reserve. Excludes support, processing and storage costs.</p>
      </details>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[800px] text-sm">
          <thead className="bg-secondary/50 text-left text-xs text-muted-foreground">
            <tr><th className="p-2">Customer</th><th>Slots in use</th><th>Region</th><th>Servers</th><th>Status</th><th>Source</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {results.map((s) => (
              <tr key={s.id} className="border-t border-border">
                <td className="p-2">{s.username || "?"}<span className="block text-xs text-muted-foreground">{s.email}</span><span className="text-xs font-semibold capitalize">{s.tier}</span></td>
                <td>{s.tier} · {s.allocatedSlots} / {s.slotCapacity} slots<br/>{s.onlineServers} / {Math.ceil(s.slotCapacity/8)} running {s.monthlyCents!=null&&<div className="text-xs text-muted-foreground">${(s.monthlyCents/100).toFixed(2)}/mo · 50% hardware budget ${(s.monthlyCents/200).toFixed(2)}{s.reservedShare!=null&&Number(nodeCost)>0&&s.monthlyCents>0&&<p>Estimated margin {(100-10000*s.reservedShare*Number(nodeCost)/s.monthlyCents).toFixed(1)}% · ${(s.monthlyCents/100-s.reservedShare*Number(nodeCost)).toFixed(2)}/mo</p>}</div>}</td>
                <td>{s.regionKey}</td>
                <td>{s.onlineServers} online · {s.savedServers} saved</td>
                <td>{s.status}</td>
                <td>{s.source}</td>
                <td className="space-x-2 whitespace-nowrap">
                  {!canManage?"Read only":s.source === "manual" ? <><button type="button" className="text-xs text-primary" onClick={() => {
                    const v = window.prompt("New slot capacity", String(s.slotCapacity));
                    if (v) patch(s.id, { slotCapacity: num(v) }, "Slots updated.");
                  }}>Resize</button>
                  {s.status === "active" ? (
                    <button type="button" className="text-xs text-amber-500" onClick={() => patch(s.id, { status: "suspended" }, "Suspended; servers stop on the next reconcile.")}>Suspend</button>
                  ) : (
                    <button type="button" className="text-xs text-emerald-500" onClick={() => patch(s.id, { status: "active" }, "Resumed.")}>Resume</button>
                  )}
                  <button type="button" className="text-xs text-red-500" onClick={() => {
                    if (window.confirm("Cancel this subscription? Servers stop; saved servers are kept.")) patch(s.id, { status: "canceled" }, "Canceled.");
                  }}>Cancel</button></> : <span className="text-xs text-muted-foreground">Managed by Stripe</span>}
                </td>
              </tr>
            ))}
            {results.length === 0 ? <tr><td className="p-3 text-muted-foreground" colSpan={7}>{subs.length?"No matching subscriptions.":"No subscriptions yet."}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ServersTab({ servers, act }: { servers: CustomerServer[]; act: (w: () => Promise<unknown>, done: string) => void }) {
  const run = (id: string, action: "stop" | "delist", done: string) =>
    act(() => api(`/api/admin/hosting/servers/${id}`, { method: "POST", body: JSON.stringify({ action }) }), done);
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[800px] text-sm">
        <thead className="bg-secondary/50 text-left text-xs text-muted-foreground">
          <tr><th className="p-2">Server</th><th>Owner</th><th>Game</th><th>Slots</th><th>State</th><th>Players</th><th>Visibility</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {servers.map((s) => (
            <tr key={s.id} className="border-t border-border">
              <td className="p-2">{s.name}</td>
              <td>{s.owner || "?"}</td>
              <td>{s.gameTitle}</td>
              <td>{s.slots}</td>
              <td>{s.online ? s.runtimeState : "stopped"}{s.statusReason ? <span className="block text-xs text-muted-foreground">{s.statusReason}</span> : null}</td>
              <td>{s.players ?? "—"}</td>
              <td>{s.visibility}</td>
              <td className="space-x-2 whitespace-nowrap">
                {s.online ? <button type="button" className="text-xs text-amber-500" onClick={() => run(s.id, "stop", "Stop requested.")}>Stop</button> : null}
                {s.visibility === "public" ? <button type="button" className="text-xs text-red-500" onClick={() => run(s.id, "delist", "Delisted from Multiplayer.")}>Delist</button> : null}
              </td>
            </tr>
          ))}
          {servers.length === 0 ? <tr><td className="p-3 text-muted-foreground" colSpan={8}>No customer servers yet.</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}
