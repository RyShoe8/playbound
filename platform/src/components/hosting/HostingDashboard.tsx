"use client";
import { countServerOptions } from "@/lib/catalogCounts";
import {MultiPassBadge} from "@/components/MultiPassBadge";
import { ServerPlanner } from "./ServerPlanner";
import type { PlannerData } from "@/lib/dedicatedHosting/plannerData";

import { ParkPicker } from "./ParkPicker";
import { ServerTokenField, serverTokenName } from "./ServerTokenField";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { InstallProgressBar } from "@/components/hosting/InstallProgressBar";
import type { InstallProgress } from "@/lib/gameHost/client";
import { HostingSupport } from "@/components/hosting/HostingSupport";
import { HostingAdmins } from "@/components/hosting/HostingAdmins";
import { Zap } from "@/components/icons";

type Server = {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: "public" | "unlisted" | "private";
  gameSlug: string;
  gameTitle: string;
  editionSlug: string | null;
  slots: number;
  online: boolean;
  runtimeState: string;
  health: string;
  players: number | null;
  host: string | null;
  port: number | null;
  statusReason: string | null;
  install?: InstallProgress | null;
};

type Game = { editionTitle?: string | null; profileKey: string; gameSlug: string; gameTitle: string; editionSlug: string | null; sizes: number[]; capEnforced: boolean };
function hostingEditionName(game: Game): string {
  const name = game.editionTitle || game.editionSlug?.replace(/-/g, " ") || "Base game";
  const prefix = `${game.gameTitle} — `;
  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

type Me = {
  subscription: null | {
    id: string;
    tierName: string;
    regionLabel: string;
    slotCapacity: number;
    allocatedSlots: number;
    runningServers: number;
    status: string;
    source: "manual" | "stripe";
    cancelAtPeriodEnd?: boolean;
    currentPeriodEnd?: string | null;
    scheduledChange?: { targetSlots: number; effectiveAt: string; state: "preparing" | "scheduled" } | null;
  };
  limits?: { maxSavedServers: number; startsDisabled: boolean };
  packages?: Array<{ slots: number; priceCents: number; currency: string }>;
  pendingUpgradeSlots?: number | null;
  games?: Game[];
  servers: Server[];
  shared?: Array<Server & { role: string }>;
  parties?: Array<{ id: string; name: string; gameSlug: string | null; slots: number; members: number }>;
  boost?: { enabled: boolean; seats: number; inUse: { partyId: string; holderUsername: string } | null };
};

const VISIBILITY_LABEL = { public: "Public", unlisted: "Unlisted", private: "Hidden" } as const;

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function statusOf(s: Server) {
  if (!s.online) return { label: "Offline", tone: "text-muted-foreground" };
  if (s.runtimeState === "running") return { label: "Online", tone: "text-emerald-500" };
  if (s.runtimeState === "failed") return { label: "Start failed", tone: "text-destructive" };
  return { label: "Starting", tone: "text-amber-500" };
}

export function HostingDashboard({planner}:{planner?:PlannerData}) {
  const [preset,setPreset]=useState<{key:string;size:number}>();
  const [me, setMe] = useState<Me | null>(null);
  const [authError, setAuthError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const starting = Boolean(me?.servers?.some((s) => s.online && s.runtimeState === "pending"));
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/hosting/me", { cache: "no-store" });
      if (res.status === 401) {
        setAuthError(true);
        return;
      }
      setMe(await res.json());
    } catch {
      /* keep the last good view */
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => void load(), starting ? 4_000 : 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load, starting]);

  async function run(key: string, work: () => Promise<unknown>, done?: string) {
    setBusy(key);
    setMessage(null);
    try {
      await work();
      if (done) setMessage(done);
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  if (authError) {
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-2xl font-bold">My Servers</h1>
        <p className="text-muted-foreground">Sign in to manage your PlayBound Dedicated servers.</p>
        <Link href="/login?callbackUrl=/hosting/servers" className="inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
          Sign in
        </Link>
      </div>
    );
  }
  if (!me) return <p className="text-muted-foreground">Loading…</p>;
  const sharedSection = me.shared?.length ? (
    <section className="space-y-3" aria-label="Shared with you">
      <h2 className="text-lg font-semibold">Shared with you</h2>
      {me.shared.map((s) => (
        <ServerRow key={s.id} server={s} free={0} busy={busy} run={run} role={s.role === "administrator" ? "Administrator" : "Moderator"} />
      ))}
    </section>
  ) : null;
  if (!me.subscription) {
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-2xl font-bold">My Servers</h1>
        <p className="text-muted-foreground">You don&apos;t have a PlayBound Dedicated plan yet.</p>
        <Link href="/hosting" className="inline-block rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-secondary">
          See hosting plans
        </Link>
        {sharedSection ? <div className="pt-6 text-left">{sharedSection}</div> : null}
        <div className="pt-6 text-left"><HostingSupport /></div>
      </div>
    );
  }

  const sub = me.subscription;
  const lineup = me.games && countServerOptions(me.games.map(g => ({key:g.profileKey})));
  const free = Math.min(sub.slotCapacity, sub.scheduledChange?.targetSlots || sub.slotCapacity) - sub.allocatedSlots;
  const atLimit = me.limits ? me.servers.length >= me.limits.maxSavedServers : false;

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">{sub.tierName}</p>
        <h1 className="text-2xl font-bold">My Servers</h1>
        <p className="text-sm text-muted-foreground">
          {sub.regionLabel} · {sub.runningServers ?? 0} / {Math.ceil(Math.min(sub.slotCapacity,sub.scheduledChange?.targetSlots||sub.slotCapacity)/8)} servers running · <strong>{sub.allocatedSlots} / {sub.slotCapacity}</strong> in use
          {sub.status !== "active" ? ` · ${sub.status.replace("_", " ")}` : ""}
        </p>
        <div className="h-2 w-full max-w-md overflow-hidden rounded bg-secondary" aria-hidden>
          <div className="h-full bg-primary" style={{ width: `${Math.min(100, (sub.allocatedSlots / sub.slotCapacity) * 100)}%` }} />
        </div>
        {sub.cancelAtPeriodEnd ? <p className="text-sm text-amber-500">Your plan is set to end {sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString() : "after the paid period"}. Your servers stay available until then.</p> : null}
        {sub.scheduledChange ? <p className="text-sm text-amber-500">{sub.scheduledChange.targetSlots} slots from {new Date(sub.scheduledChange.effectiveAt).toLocaleDateString()} · {sub.scheduledChange.state === "preparing" ? "billing schedule pending" : "scheduled"}. New server starts are limited to {sub.scheduledChange.targetSlots} slots now.</p> : null}
        {me.pendingUpgradeSlots ? <p className="text-sm text-amber-500">Upgrade to {me.pendingUpgradeSlots} slots is being reconciled. Extra capacity is reserved; contact hosting support if this stays pending.</p> : null}
        {sub.source === "stripe" && (sub.status === "active" || sub.status === "past_due") ? <button type="button" disabled={busy !== null} className="text-sm text-primary underline disabled:opacity-50" onClick={() => {
          if (!sub.cancelAtPeriodEnd && !window.confirm("End your Dedicated Basic plan after the current paid period? Your servers will stay available until then.")) return;
          void run("billing", () => api("/api/hosting/subscription", { method: "PATCH", body: JSON.stringify({ cancelAtPeriodEnd: !sub.cancelAtPeriodEnd }) }), sub.cancelAtPeriodEnd ? "Cancellation removed." : "Cancellation scheduled for the end of your paid period.");
        }}>{sub.cancelAtPeriodEnd ? "Keep my plan" : "Cancel at period end"}</button> : null}
        {sub.source === "stripe" && sub.status === "active" && !sub.cancelAtPeriodEnd && !sub.scheduledChange && !me.pendingUpgradeSlots ? <div className="flex flex-wrap items-center gap-2 pt-2 text-sm">
          <span className="text-muted-foreground">Need more slots?</span>
          {(me.packages || []).filter((p) => p.slots > sub.slotCapacity).map((p) => <button key={p.slots} type="button" disabled={busy !== null} className="rounded border border-border px-2 py-1 hover:bg-secondary disabled:opacity-50" onClick={() => {
            if (!window.confirm(`Upgrade to ${p.slots} slots for $${(p.priceCents / 100).toFixed(2)}/${p.currency.toUpperCase()} per month? Stripe may charge a prorated amount now.`)) return;
            void run("billing", () => api("/api/hosting/subscription", { method: "POST", body: JSON.stringify({ slots: p.slots }) }), "Plan upgraded.");
          }}>{p.slots} slots · ${(p.priceCents / 100).toFixed(2)}/mo</button>)}
          {(me.packages || []).filter((p) => p.slots < sub.slotCapacity).map((p) => <button key={p.slots} type="button" disabled={busy !== null || sub.allocatedSlots > p.slots} className="rounded border border-border px-2 py-1 hover:bg-secondary disabled:opacity-50" title={sub.allocatedSlots > p.slots ? "Stop enough servers first" : undefined} onClick={() => {
            if (!window.confirm(`Schedule ${p.slots} slots for $${(p.priceCents / 100).toFixed(2)}/${p.currency.toUpperCase()} per month, starting next billing period? New server starts will be limited to ${p.slots} slots now.`)) return;
            void run("billing", () => api("/api/hosting/subscription", { method: "PUT", body: JSON.stringify({ slots: p.slots }) }), "Downgrade scheduled for the next billing period.");
          }}>{p.slots} slots next period · ${(p.priceCents / 100).toFixed(2)}/mo</button>)}
        </div> : null}
      </header>

      <HostingAdmins />

      {me.limits?.startsDisabled ? (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">Server starts are temporarily paused.</p>
      ) : null}
      {message ? <p className="rounded-lg border border-border bg-secondary/50 p-3 text-sm" role="status">{message}</p> : null}

      <section className="space-y-3" aria-label="Saved servers">
        {me.servers.length === 0 ? <p className="text-sm text-muted-foreground">No servers yet. Create one below.</p> : null}
        {me.servers.map((s) => (
          <ServerRow key={s.id} server={s} free={free} busy={busy} run={run} />
        ))}
      </section>

      {me.parties?.length ? (
        <section className="space-y-2" aria-label="Parties on your slots">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Parties on your slots</h2>
          {me.parties.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
              <div>
                <p className="font-semibold">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  Party · {p.slots} slots · {p.members} {p.members === 1 ? "player" : "players"} · slots come back when the party ends
                </p>
              </div>
              <Link href={`/party/${p.id}`} className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-secondary">
                Open party
              </Link>
            </div>
          ))}
        </section>
      ) : null}

      {me.boost?.enabled ? (
        <p className="flex items-center gap-2 text-sm">
          <Zap className="size-4" />
          {me.boost.inUse ? (
            <span>
              Party Boost in use by {me.boost.inUse.holderUsername}<MultiPassBadge name={me.boost.inUse.holderUsername}/> ·{" "}
              <Link href={`/party/${me.boost.inUse.partyId}`} className="text-primary hover:underline">open party</Link>
            </span>
          ) : (
            <span>Party Boost available · adds {me.boost.seats} slots to any party you or your admins join</span>
          )}
        </p>
      ) : null}

      <details className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer font-semibold">Games on your plan · {lineup ? `${lineup.gameCount} games · ${lineup.serverChoiceCount} server options` : "List unavailable"}</summary>
        <ul className="my-4 grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">
          {me.games?.map(g=><li key={g.profileKey} className="rounded-lg bg-background p-3 text-sm"><strong>{g.gameTitle}</strong><div className="text-muted-foreground">{hostingEditionName(g)} · {g.sizes[0] === g.sizes.at(-1) ? g.sizes[0] : g.sizes[0]+"–"+g.sizes.at(-1)} slots</div></li>)}
        </ul>
        <Link href="/hosting#dedicated-games" className="mr-4 text-sm font-semibold text-primary">Compare packages</Link>
        <Link href="/hosting#party-games" className="text-sm font-semibold text-primary">Browse all party games</Link>
      </details>
      {sharedSection}
      {planner && !creating && !atLimit && <details className="rounded-xl border border-border bg-card p-5">
        <summary className="cursor-pointer font-semibold">Plan another server</summary>
        <ServerPlanner data={planner} account={me} create={(key,size)=>{
          setPreset({key,size});setCreating(true);
          requestAnimationFrame(()=>document.getElementById("create-server")?.scrollIntoView({block:"start"}));
        }}/>
      </details>}
      <section id="create-server" className="scroll-mt-20 rounded-xl border border-border bg-card p-5">
        {creating ? (
          <CreateServer preset={preset}
            games={me.games || []}
            free={free}
            capacity={sub.slotCapacity}
            onCancel={() => {setPreset(undefined);setCreating(false)}}
            onCreate={(body, start) =>
              run("create", async () => {
                const { server } = await api("/api/hosting/servers", { method: "POST", body: JSON.stringify(body) });
                if (start) await api(`/api/hosting/servers/${server.id}/action`, { method: "POST", body: JSON.stringify({ action: "start" }) });
                setPreset(undefined);setCreating(false);
              }, start ? "Server created and starting." : "Server saved.")
            }
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={atLimit}
              onClick={() => setCreating(true)}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              + Create Server
            </button>
            <StartPartyOnPlan free={free} />
          </div>
        )}
        {atLimit ? (
          <p className="mt-2 text-xs text-muted-foreground">
            You&apos;ve saved {me.limits?.maxSavedServers} servers, the most a plan can keep. Delete one to create another.
          </p>
        ) : null}
      </section>
      <HostingSupport servers={me.servers.map((server) => ({ id: server.id, name: server.name }))} />
    </div>
  );
}

function ServerRow({
  server: s,
  free,
  busy,
  run,
  role,
}: {
  server: Server;
  free: number;
  busy: string | null;
  run: (key: string, work: () => Promise<unknown>, done?: string) => Promise<void>;
  role?: string;
}) {
  const status = statusOf(s);
  const action = (a: "start" | "stop") =>
    run(`${s.id}:${a}`, () => api(`/api/hosting/servers/${s.id}/action`, { method: "POST", body: JSON.stringify({ action: a }) }));
  const canStart = !s.online && s.slots <= free;
  const owner = !role;

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4">
      <div>
        <h2 className="font-semibold">
          <Link href={`/hosting/servers/${s.id}`} className="hover:text-primary">{s.name}</Link>
        </h2>
        <p className="text-sm text-muted-foreground">
          {s.gameTitle}
          {s.editionSlug ? ` • ${s.editionSlug}` : ""} · {s.slots} slots · {VISIBILITY_LABEL[s.visibility]}
          {role ? ` · ${role}` : ""}
        </p>
        <p className={`text-sm font-medium ${status.tone}`}>
          {status.label}
          {s.online && s.players !== null ? ` · ${s.players} / ${s.slots} players` : ""}
        </p>
        {s.online && s.runtimeState === "pending" && s.install ? <InstallProgressBar install={s.install} className="mt-2 w-80 max-w-full" /> : null}
        {s.runtimeState === "failed" && s.statusReason ? <p className="mt-1 max-w-md text-xs text-destructive">{s.statusReason}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {owner ? (
          s.online ? (
            <button type="button" className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50" disabled={busy !== null} onClick={() => void action("stop")}>
              Stop
            </button>
          ) : (
            <button
              type="button"
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              disabled={busy !== null || !canStart}
              title={canStart ? undefined : `Needs ${s.slots} free slots; ${free} free`}
              onClick={() => void action("start")}
            >
              Start
            </button>
          )
        ) : null}
        <Link href={`/hosting/servers/${s.id}`} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-secondary">
          Manage
        </Link>
      </div>
    </div>
  );
}

function CreateServer({
  preset, games,
  free,
  capacity,
  onCancel,
  onCreate,
}: {
  preset?: {key:string;size:number};
  games: Game[];
  free: number;
  capacity: number;
  onCancel: () => void;
  onCreate: (body: Record<string, unknown>, start: boolean) => void;
}) {
  const [profileKey, setProfileKey] = useState(preset?.key || games[0]?.profileKey || "");
  const game = games.find((g) => g.profileKey === profileKey);
  const gameGroups = [...new Map(games.map((g) => [g.gameSlug, g.gameTitle])).entries()];
  const editionsForGame = games.filter((g) => g.gameSlug === game?.gameSlug);
  const sizes = (game?.sizes || []).filter((n) => n >= 2 && n <= capacity);
  const [slots, setSlots] = useState<number>(preset?.size || sizes[0] || 2);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState("public");
  const size = sizes.includes(slots) ? slots : sizes[0];
  const [token, setToken] = useState("");
  const needsToken = Boolean(serverTokenName(game?.gameSlug ?? ""));
  const [park, setPark] = useState("");
  const needsPark = profileKey === "rollercoaster-tycoon:openrct2";
  const missingToken = (needsToken && !token.trim()) || (needsPark && !park);
  const body = { profileKey, slots: size, name, description, visibility, ...(needsToken ? {token} : {}), ...(needsPark ? {park} : {}) };

  if (!games.length) return <p className="text-sm text-muted-foreground">No games are available for new servers right now.</p>;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Create a server</h2>
      <label className="block text-sm">
        Game
        <select className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5" value={game?.gameSlug || ""} onChange={(e) => { setPark(""); setToken(""); setProfileKey(games.find((g) => g.gameSlug === e.target.value)?.profileKey || ""); }}>
          {gameGroups.map(([slug, title]) => <option key={slug} value={slug}>{title}</option>)}
        </select>
      </label>
      {editionsForGame.length > 1 ? <label className="block text-sm">
        Edition
        <select className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5" value={profileKey} onChange={(e) => {setPark(""); setToken(""); setProfileKey(e.target.value);}}>
          {editionsForGame.map((g) => <option key={g.profileKey} value={g.profileKey}>
            {hostingEditionName(g)}
          </option>)}
        </select>
      </label> : game?.editionSlug ? <p className="text-sm text-muted-foreground">Edition: {hostingEditionName(game)}</p> : null}
      <label className="block text-sm">
        {game?.capEnforced ? "Player count" : "Server capacity"} ({free} slots free now)
        <select className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5" value={size || ""} onChange={(e) => setSlots(Number(e.target.value))}>
          {sizes.map((n) => <option key={n} value={n}>{game?.capEnforced ? `${n} players` : `${n} capacity slots`}</option>)}
        </select>
        {game && !game.capEnforced ? <span className="mt-1 block text-xs text-muted-foreground">This game does not enforce a player cap. Your server uses the selected capacity slots.</span> : null}
      </label>
      <label className="block text-sm">
        Server name
        <input className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Friday Night Red Alert" />
      </label>
      <label className="block text-sm">
        Description
        <input className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Casual games. Everyone welcome." />
      </label>
      <label className="block text-sm">
        Visibility
        <select className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
          <option value="public">Public — listed in Multiplayer</option>
          <option value="unlisted">Unlisted — join by link or invite</option>
          <option value="private">Hidden — no public page</option>
        </select>
      </label>
      {needsPark && <ParkPicker onChange={setPark} />}
      {needsToken && <ServerTokenField slug={game!.gameSlug} value={token} onChange={setToken} />}
      <div className="flex flex-wrap gap-2">
        <button disabled={missingToken} type="button" className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-secondary" onClick={() => onCreate(body, false)}>
          Save Setup
        </button>
        <button
          type="button"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          disabled={missingToken || !size || size > free}
          title={size && size > free ? `Needs ${size} free slots` : undefined}
          onClick={() => onCreate(body, true)}
        >
          Create &amp; Start
        </button>
        <button type="button" className="px-3 py-2 text-sm text-muted-foreground" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * Start a party that runs on this plan's free slots.
 *
 * Opens the normal party screen afterwards; the only choice here is how many
 * slots the party holds, in the plan's 4-slot steps. The slots come back when
 * the party ends.
 */
function StartPartyOnPlan({ free }: { free: number }) {
  const sizes = [4, 8, 12, 16, 20, 24, 28, 32].filter((n) => n <= free);
  const [slots, setSlots] = useState<number>(() => sizes.includes(8) ? 8 : sizes.at(-1) || 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  if (sizes.length === 0) {
    return <span className="text-xs text-muted-foreground">Start a party: no free slots right now. Stop a server first.</span>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-sm">
        <span className="sr-only">Party slots</span>
        <select
          value={slots}
          onChange={(e) => setSlots(Number(e.target.value))}
          className="rounded-lg border border-border bg-background px-2 py-2 text-sm"
        >
          {sizes.map((n) => <option key={n} value={n}>{n} slots</option>)}
        </select>
      </label>
      <button
        type="button"
        disabled={busy}
        className="rounded-lg border border-primary/50 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const data = await api("/api/parties", { method: "POST", body: JSON.stringify({ subscriptionSlots: slots, visibility: "friends" }) });
            router.push(`/party/${data.party.id}`);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not start the party");
            setBusy(false);
          }
        }}
      >
        {busy ? "Starting…" : "Start a Party"}
      </button>
      <span className="text-xs text-muted-foreground">{free} slots free</span>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}
