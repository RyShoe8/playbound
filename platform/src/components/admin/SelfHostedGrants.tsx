"use client";
import {MultiPassBadge} from "@/components/MultiPassBadge";
import { useState, useEffect } from "react";
import { ChevronDown, RefreshCw, Search, Plus } from "@/components/icons";

type Machine = {
  id: string;
  name: string;
  cloud?: "windows" | "ubuntu";
  claimUntil?: string;
  lastSeen?: string;
};
type Account = {
  owner: string;
  username: string;
  limit: number;
  active: boolean;
  billingState?: string;
  billingInterval?: string;
  billingCancel?: boolean;
  paidUntil?: string;
  machines: Machine[];
};
type Snapshot = {
  attention?: {
    username: string;
    reason: string;
    region: string;
    reference: string;
    imported: boolean;
  }[];
  pricesReady: boolean;
  canSync: boolean;
  stripeMode: "live" | "test" | "off";
  sandbox: boolean;
  live?: boolean;
  forge?: boolean;
  orbit?: boolean;
  enabled: boolean;
  canManage: boolean;
  plans: { machines: number; monthly: number; yearly: number }[];
  accounts: Account[];
};
const path = "/api/admin/hosting/self-hosted";
const control =
  "min-h-10 rounded-lg border border-border bg-background px-3 py-2 text-sm";
const button =
  control + " font-semibold hover:bg-secondary disabled:opacity-50";
const primary =
  "min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const route = (m: Machine) => (m.cloud ? "Orbit" : "Forge");
function status(a: Account) {
  if (!a.billingState) return a.active ? "Active" : "Suspended";
  if (a.active) return a.billingCancel ? "Ending" : "Active";
  return (
    (
      {
        pending: "Checkout pending",
        canceled: "Ended",
        past_due: "Past due",
        active: "Expired",
        incomplete: "Incomplete",
        unpaid: "Unpaid",
        price_mismatch: "Check price",
      } as Record<string, string>
    )[a.billingState] || "Check billing"
  );
}

export function SelfHostedGrants({
  privateTesting,
}: {
  privateTesting: boolean;
}) {
  const [data, setData] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [message, notify] = useState("");
  const [error, setError] = useState("");
  const [query, search] = useState("");
  const [grant, setGrant] = useState(false);
  const [filter, choose] = useState("All");
  const [confirm, setConfirm] = useState<{
    owner: string;
    id?: string;
    label: string;
    detail: string;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const next = await res.json();
        if (!controller.signal.aborted) {
          setData(next);
          setError("");
          notify((previous) =>
            previous === "Refreshing licenses…"
              ? "Licenses refreshed."
              : previous,
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          notify("");
          setError("Could not load machine licenses. Refresh to retry.");
        }
      });
    return () => controller.abort();
  }, [refresh]);
  async function save(body: object) {
    if (busy || !data?.canManage) return;
    setBusy(true);
    notify("");
    setError("");
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw Error((await res.json()).error || "Update failed.");
      setGrant(false);
      setConfirm(undefined);
      const result = await res.json();
      notify(
        result.synced
          ? "Verified " +
              result.synced +
              " prices in Stripe. Created " +
              result.created +
              ". Sales remain closed."
          : "Access updated.",
      );
      setRefresh((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh and retry.");
    } finally {
      setBusy(false);
    }
  }
  const accounts = data?.accounts ?? [];
  const term = query.trim().toLowerCase();
  const shown = accounts.filter(
    (a) =>
      (filter === "All" || a.machines.some((m) => route(m) === filter)) &&
      [a.username, ...a.machines.map((m) => m.name)].some((v) =>
        v.toLowerCase().includes(term),
      ),
  );
  const manage = privateTesting && data?.canManage;
  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-xl font-bold">Machine licenses</h2>
          <p className="text-sm text-muted-foreground">
            {!data
              ? "Checking availability…"
              : data.live
                ? "Live software checkout"
                : data.sandbox
                  ? "Stripe test mode · No live payments"
                  : data.enabled
                    ? "New orders closed"
                    : "Software management is off"}
          </p>
          {data?.enabled && (
            <p className="text-sm text-muted-foreground">
              New connections · Forge {data.forge ? "open" : "closed"} · Orbit{" "}
              {data.orbit ? "open" : "closed"}
            </p>
          )}
        </div>
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() => {
            setRefresh((n) => n + 1);
            notify("Refreshing licenses…");
          }}
        >
          <RefreshCw className="mr-2 inline size-4" aria-hidden />
          Refresh
        </button>
        {manage && (
          <button
            type="button"
            className={primary}
            aria-expanded={grant}
            onClick={() => {
              setGrant(!grant);
              setConfirm(undefined);
              notify("");
            }}
          >
            {grant ? (
              "Close"
            ) : (
              <>
                <Plus className="mr-1 inline size-4" aria-hidden />
                Grant access
              </>
            )}
          </button>
        )}
      </header>
      {data?.enabled && (
        <details className="rounded-xl border border-border bg-card p-4 text-sm">
          <summary className="cursor-pointer font-semibold">
            Stripe ·{" "}
            {data.stripeMode === "off"
              ? "Billing disabled"
              : data.stripeMode === "live"
                ? "Live account"
                : "Test account"}{" "}
            · {data.pricesReady ? "Prices configured" : "Prices pending"}
          </summary>
          <table className="my-3 w-full text-right tabular-nums">
            <thead>
              <tr>
                <th className="text-left">Machines</th>
                <th>Monthly</th>
                <th>Annual</th>
              </tr>
            </thead>
            <tbody>
              {data.plans.map((plan) => (
                <tr className="border-t border-border" key={plan.machines}>
                  <td className="py-2 text-left">{plan.machines}</td>
                  <td>${(plan.monthly / 100).toFixed(2)}</td>
                  <td>${(plan.yearly / 100).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {manage && data.canSync && (
            <>
              <p className="mb-3 text-muted-foreground">
                Sync creates missing machine prices and a separate billing
                portal in Stripe. Arena subscriptions stay unchanged. Sales stay
                closed.
              </p>
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() =>
                  void save({ op: "syncPrices", mode: data.stripeMode })
                }
              >
                Sync {data.stripeMode} prices
              </button>
            </>
          )}
        </details>
      )}
      {!!data?.attention?.length && (
        <details className="rounded-lg border border-amber-500/40 p-3 text-sm">
          <summary className="cursor-pointer font-medium">
            Orbit · {data.attention.length} deployments to review
          </summary>
          <p className="my-2 text-muted-foreground">
            AWS charges may continue. Ask the owner to verify Lightsail in My
            Servers. Removing access does not terminate an instance.
          </p>
          {data.attention.map((item) => (
            <p key={item.username + item.reference}>
              {item.username}<MultiPassBadge name={item.username}/> · {item.region} ·{" "}
              {item.imported ? "Imported" : "Created"} · {item.reference} ·{" "}
              {item.reason}
            </p>
          ))}
        </details>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {grant && manage && (
        <form
          className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void save({
              op: "grant",
              user: form.get("user"),
              limit: Number(form.get("limit")),
            });
          }}
        >
          <label className="grid grow gap-1 text-sm">
            Username or email
            <input
              className={control}
              name="user"
              autoComplete="off"
              required
              maxLength={200}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Machine limit
            <select className={control} name="limit">
              {data.plans.map((p) => (
                <option key={p.machines} value={p.machines}>
                  {p.machines}
                </option>
              ))}
            </select>
          </label>
          <button className={primary} disabled={busy}>
            Save grant
          </button>
          <p className="w-full text-sm text-muted-foreground">
            Creates or updates manual access across Forge and Orbit. No charges
            or Arena slots.
          </p>
        </form>
      )}
      {data && (
        <details
          open={!data.enabled}
          className="rounded-xl border border-border bg-card px-4"
        >
          <summary className="cursor-pointer py-3 font-semibold">
            Software pricing
          </summary>
          <div className="grid gap-3 pb-4 sm:grid-cols-3">
            {data.plans.map((p) => (
              <div key={p.machines} className="rounded-lg bg-secondary/60 p-3">
                <strong>
                  {p.machines} {p.machines === 1 ? "machine" : "machines"}
                </strong>
                <p className="mt-1 text-sm">
                  ${(p.monthly / 100).toFixed(2)}/month · ${p.yearly / 100}/year
                </p>
              </div>
            ))}
          </div>
          <p className="pb-4 text-sm text-muted-foreground">
            One license covers any mix of Forge and Orbit machines. Cloud
            providers bill customers directly.
          </p>
        </details>
      )}
      {data?.enabled && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative grow">
              <Search
                className="absolute left-3 top-3 size-4 text-muted-foreground"
                aria-hidden
              />
              <input
                className={control + " w-full pl-10"}
                type="search"
                aria-label="Find a customer or machine"
                placeholder="Find a customer or machine"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <div role="group" aria-label="Machine type" className="flex gap-1">
              {["All", "Forge", "Orbit"].map((f) => (
                <button
                  type="button"
                  className={
                    button +
                    " aria-pressed:border-primary aria-pressed:bg-primary/10"
                  }
                  aria-pressed={filter === f}
                  key={f}
                  onClick={() => choose(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {shown.length === 0 && (
              <p className="p-5 text-sm text-muted-foreground">
                {accounts.length
                  ? "No matching licenses."
                  : "No machine licenses yet."}
              </p>
            )}
            {shown.map((a) => (
              <details key={a.owner} className="group px-4">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-5 gap-y-1 py-4">
                  <strong className="min-w-32 flex-1 break-all">
                    {a.username}<MultiPassBadge name={a.username}/>
                  </strong>
                  <span className="text-sm text-muted-foreground">
                    {a.billingState
                      ? data?.sandbox
                        ? "Stripe test"
                        : "Stripe"
                      : "Manual"}
                  </span>
                  <span className="text-sm tabular-nums">
                    {a.machines.length} / {a.limit} machines
                  </span>
                  <span
                    className={
                      a.active
                        ? "text-sm font-semibold text-emerald-500"
                        : "text-sm text-muted-foreground"
                    }
                  >
                    {status(a)}
                  </span>
                  <ChevronDown
                    className="size-4 group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                {a.paidUntil && (
                  <p className="mb-3 text-sm">
                    {a.billingCancel ? "Ends" : "Paid through"}{" "}
                    {new Date(a.paidUntil).toLocaleDateString()} ·{" "}
                    {a.billingInterval === "month" ? "Monthly" : "Annual"}
                  </p>
                )}
                {!a.machines.length && (
                  <p className="pb-3 text-sm text-muted-foreground">
                    No machines connected.
                  </p>
                )}
                {a.machines.map((m) => (
                  <div
                    className="flex flex-wrap items-center gap-3 border-t border-border py-3 text-sm"
                    key={m.id}
                  >
                    <span
                      className={m.cloud ? "text-sky-500" : "text-violet-500"}
                    >
                      {route(m)}
                    </span>
                    <span className="mr-auto break-all">{m.name}</span>
                    <span>
                      {m.claimUntil
                        ? "Setup pending"
                        : m.lastSeen
                          ? "Last seen " + new Date(m.lastSeen).toLocaleString()
                          : "Waiting for connection"}
                    </span>
                    {manage && (
                      <button
                        type="button"
                        className={button}
                        onClick={() =>
                          setConfirm({
                            owner: a.owner,
                            id: m.id,
                            label: "Disconnect " + m.name + "?",
                            detail:
                              "This frees one machine seat. The server keeps running." +
                              (m.cloud ? " Cloud charges continue." : ""),
                          })
                        }
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                ))}
                {manage && a.active && !a.billingState && (
                  <button
                    className="mb-3 py-2 text-sm text-red-500"
                    onClick={() =>
                      setConfirm({
                        owner: a.owner,
                        label: "Suspend " + a.username + "?",
                        detail:
                          "All machines will be disconnected. Servers keep running and any cloud charges continue.",
                      })
                    }
                  >
                    Suspend grant
                  </button>
                )}
                {manage && confirm?.owner === a.owner && (
                  <div className="mb-4 space-y-2 rounded-lg border border-border p-3">
                    <strong>{confirm.label}</strong>
                    <p className="text-sm">{confirm.detail}</p>
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => setConfirm(undefined)}
                    >
                      Cancel
                    </button>
                    <button
                      className={button + " ml-2 text-red-500"}
                      disabled={busy}
                      onClick={() =>
                        void save({
                          owner: a.owner,
                          ...(confirm.id
                            ? { op: "disconnect", id: confirm.id }
                            : { op: "suspend" }),
                        })
                      }
                    >
                      {confirm.id ? "Disconnect machine" : "Suspend access"}
                    </button>
                  </div>
                )}
              </details>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
