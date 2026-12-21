"use client";
import { useEffect, useState } from "react";
import { MultiPassMark, MultiPassBadge } from "@/components/MultiPassBadge";
import Link from "next/link";

type Dashboard = {
  mode: "live" | "test" | "unavailable";
  stats: Record<string, number>;
  matched?: string;
  enabled: boolean;
  enrollment: boolean;
  disabled: number[];
  graceDays: number;
  plans: {
    seats: number;
    cents: number;
    price: string;
    count: number;
    available: boolean;
  }[];
  rows: {
    username: string;
    status: string;
    subscription?: string;
    additionalPartySlots: number;
    periodEnd?: string;
    grantUntil?: string;
  }[];
  events: {
    at: string;
    actor: string;
    user: string;
    action: string;
    detail: string;
  }[];
  games: { title: string; slug: string; status: string }[];
};
const control = "rounded-lg border border-border bg-background p-2 text-sm";
const btn =
  "rounded-lg bg-primary px-4 py-2 font-bold text-primary-foreground disabled:opacity-50";
const box = "space-y-3 rounded-xl border border-border bg-card p-5";
function PackageCheck({ slug }: { slug: string }) {
  const [rows, setRows] =
    useState<
      {
        edition: string;
        platform: string;
        key: string | null;
        status: string;
        issue?: string;
        bytes?: number;
      }[]
    >();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function check() {
    setBusy(true);
    setFailed(false);
    setRows(undefined);
    try {
      const r = await fetch(
        "/api/admin/multi-pass?packages=" + encodeURIComponent(slug),
        { cache: "no-store" },
      );
      if (!r.ok) throw Error();
      setRows(await r.json());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <button className={control} disabled={busy} onClick={check}>
        {busy ? "Checking…" : "Check packages"}
      </button>
      {failed && (
        <p role="alert">
          Package check failed. Retry or verify the game’s catalog entry.
        </p>
      )}
      {rows && (
        <ul aria-live="polite" className="space-y-2 text-sm">
          {rows.map((r) => (
            <li
              key={r.edition + ":" + r.platform}
              className="rounded-lg bg-background p-3"
            >
              <strong>
                {r.edition} · {r.platform}
              </strong>{" "}
              ·{" "}
              <span className={r.bytes ? "text-emerald-500" : "text-amber-500"}>
                {r.status}
                {r.bytes
                  ? " · " +
                    (r.bytes / 1048576).toLocaleString(undefined, {
                      maximumFractionDigits: 2,
                    }) +
                    " MB"
                  : ""}
              </span>
              {r.issue && <p className="text-amber-500">{r.issue}</p>}
              {r.key && (
                <code className="block break-all text-xs text-muted-foreground">
                  {r.key}
                </code>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
export function PassAdmin() {
  const [data, setData] = useState<Dashboard>();
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState<{ name: string; ok: boolean }[]>();
  async function verify() {
    setBusy(true);
    setError("");
    setChecks(undefined);
    try {
      const r = await fetch("/api/admin/multi-pass?checks=1", {
        cache: "no-store",
      });
      if (!r.ok) throw Error();
      setChecks(await r.json());
    } catch {
      setError("Could not verify the deployed settings. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function load(q: string, change?: object) {
    setBusy(true);
    setError("");
    try {
      if (change) {
        setChecks(undefined);
        const r = await fetch("/api/admin/multi-pass", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(change),
        });
        if (!r.ok) {
          setError(
            (await r.json()).error || "Could not update membership settings.",
          );
          return;
        }
        window.dispatchEvent(new Event("multi-pass-changed"));
      }
      const r = await fetch(
        "/api/admin/multi-pass?q=" + encodeURIComponent(q),
        { cache: "no-store" },
      );
      if (!r.ok) throw Error();
      setData(await r.json());
    } catch {
      setError(
        "Could not complete the request. Check the account and settings.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => void load(""), 0);
    return () => clearTimeout(timer);
  }, []);
  return (
    <main className="space-y-5 p-6">
      <h1 className="text-3xl font-black">
        <MultiPassMark size={36} /> Multi Pass
      </h1>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {Object.entries({
              active: "Active paid",
              mrr: "Monthly revenue",
              arr: "Annual run rate",
              joined: "New · 30d",
              canceled: "Canceled · 30d",
              churn: "Churn · 30d",
              failed: "Billing issues",
              used: "Extra seats in use",
              installs: "Exclusive installs",
            }).map(([k, label]) => (
              <div key={k} className={box}>
                <span className="text-sm text-muted-foreground">{label}</span>
                <p className="text-2xl font-bold">
                  {["mrr", "arr"].includes(k)
                    ? "$" + data.stats[k] / 100
                    : data.stats[k]}
                  {k === "churn" ? "%" : ""}
                </p>
              </div>
            ))}
          </div>
          <section className={box}>
            <h2 className="font-bold">PlayBound Stripe · {data.mode}</h2>
            <p className="text-sm text-muted-foreground">
              Check saved prices and the shared billing connection before
              opening enrollment.
            </p>
            <div className="flex flex-wrap gap-3">
              <button disabled={busy} className={btn} onClick={verify}>
                Check configuration
              </button>
              {data.mode !== "unavailable" &&
                !data.enabled &&
                data.plans.some((p) => !p.price) && (
                  <button
                    className={btn}
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Prepare missing Multi Pass prices in Stripe " +
                            data.mode +
                            " mode? This uses saved settings, creates missing prices and keeps enrollment closed.",
                        )
                      )
                        void load(query, {
                          action: "prepare",
                          mode: data.mode,
                        });
                    }}
                  >
                    Prepare missing prices
                  </button>
                )}
            </div>
            {checks && (
              <ul
                aria-live="polite"
                className="grid gap-2 text-sm sm:grid-cols-2"
              >
                {checks.map((c) => (
                  <li key={c.name}>
                    <strong
                      className={c.ok ? "text-emerald-500" : "text-amber-500"}
                    >
                      {c.ok ? "Verified" : "Review"}
                    </strong>{" "}
                    · {c.name}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <details className={box}>
            <summary className="cursor-pointer font-bold">
              Billing settings · Enrollment{" "}
              {data.enrollment ? "enabled" : "closed"}
            </summary>
            <form
              key={JSON.stringify([
                data.plans,
                data.enabled,
                data.disabled,
                data.graceDays,
              ])}
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                void load(query, {
                  action: "settings",
                  enabled: d.has("enabled"),
                  graceDays: Number(d.get("grace")),
                  prices: data.plans.map((p) =>
                    String(d.get("price" + p.seats)).trim(),
                  ),
                  disabled: data.plans
                    .filter((p) => !d.has("tier" + p.seats))
                    .map((p) => p.seats),
                });
              }}
            >
              <label>
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={data.enabled}
                />{" "}
                Allow new sales when deployment permits
              </label>
              {data.plans.map((p) => (
                <div
                  key={p.seats}
                  className="flex flex-wrap items-center gap-3"
                >
                  <label>
                    <input
                      type="checkbox"
                      name={"tier" + p.seats}
                      defaultChecked={!data.disabled.includes(p.seats)}
                    />{" "}
                    +{p.seats} · ${p.cents / 100}/month · {p.count} paid
                  </label>
                  <input
                    className={control}
                    aria-label={"Stripe price +" + p.seats}
                    name={"price" + p.seats}
                    placeholder="price_…"
                    defaultValue={p.price}
                  />
                  <span>{p.available ? "Available" : "Closed"}</span>
                </div>
              ))}
              <label>
                Grace days{" "}
                <input
                  name="grace"
                  className={control}
                  type="number"
                  min="0"
                  max="30"
                  defaultValue={data.graceDays}
                />
              </label>{" "}
              <button disabled={busy} className={btn}>
                Save settings
              </button>
            </form>
          </details>
          <section className={box}>
            <h2 className="font-bold">Members</h2>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void load(query);
              }}
            >
              <input
                className={control}
                placeholder="Exact username"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button disabled={busy} className={btn}>
                Search
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  void load("");
                }}
              >
                Reset
              </button>
            </form>
            {data.rows.map((r) => (
              <p key={r.username}>
                {r.username}
                <MultiPassBadge name={r.username} /> · +{r.additionalPartySlots}{" "}
                · {r.status} {r.subscription}{" "}
                {r.periodEnd && "· Period ends " + r.periodEnd.slice(0, 10)}{" "}
                {r.grantUntil && "· Grant ends " + r.grantUntil.slice(0, 10)}
              </p>
            ))}
            {data.matched && (
              <div className="space-y-3">
                <strong>
                  Manage {data.matched}
                  <MultiPassBadge name={data.matched} />
                </strong>
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const d = new FormData(e.currentTarget);
                    void load(data.matched!, {
                      action: "grant",
                      username: data.matched,
                      seats: Number(d.get("seats")),
                      days: Number(d.get("days")),
                    });
                  }}
                >
                  <select
                    className={control}
                    name="seats"
                    aria-label="Complimentary tier"
                  >
                    {data.plans.map((p) => (
                      <option key={p.seats} value={p.seats}>
                        +{p.seats}
                      </option>
                    ))}
                  </select>
                  <label>
                    Days{" "}
                    <input
                      className={control}
                      type="number"
                      name="days"
                      required
                      min="1"
                      max="3650"
                      defaultValue="30"
                    />
                  </label>
                  <button className={btn} disabled={busy}>
                    Grant pass
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Revoke complimentary access for " +
                            data.matched +
                            "?",
                        )
                      )
                        void load(data.matched!, {
                          action: "revoke",
                          username: data.matched,
                        });
                    }}
                  >
                    Revoke grant
                  </button>
                </form>
                {!!data.games.length && (
                  <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const d = new FormData(e.currentTarget);
                      if (
                        confirm(
                          "Record permanent ownership for " +
                            data.matched +
                            "?",
                        )
                      )
                        void load(data.matched!, {
                          action: "ownership",
                          username: data.matched,
                          slug: d.get("slug"),
                          reference: d.get("reference"),
                        });
                    }}
                  >
                    <select name="slug" className={control}>
                      {data.games.map((g) => (
                        <option key={g.slug} value={g.slug}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                    <input
                      name="reference"
                      required
                      placeholder="Purchase reference"
                      className={control}
                    />
                    <button disabled={busy}>Record purchase</button>
                  </form>
                )}
              </div>
            )}
          </section>
          <section className={box}>
            <h2 className="font-bold">PlayBound Exclusives</h2>
            <p>
              Manage inclusion under Access &amp; pricing in the{" "}
              <Link className="underline" href="/admin/games">
                game editor
              </Link>
              .
            </p>
            {data.games.map((g) => (
              <div
                key={g.slug}
                className="space-y-2 border-t border-border pt-3"
              >
                <Link
                  className="block underline"
                  href={"/admin/games/" + g.slug}
                >
                  {g.title} · {g.status}
                </Link>
                <PackageCheck slug={g.slug} />
              </div>
            ))}
          </section>
          <section className={box}>
            <h2 className="font-bold">Recent billing and account activity</h2>
            {data.events.map((e, i) => (
              <p key={i} className="break-words text-sm">
                {new Date(e.at).toLocaleString()} · {e.user} · {e.action} ·{" "}
                {e.detail} · {e.actor}
              </p>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
