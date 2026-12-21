"use client";
import { useState, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { MachineReadinessPanel } from "./MachineReadinessPanel";
import {
  plans,
  includesPlan,
  type Selection,
} from "@/lib/dedicatedHosting/arenaPolicy";
import type { arenaAudit } from "@/lib/dedicatedHosting/arenaAudit";
type View = Awaited<ReturnType<typeof arenaAudit>>["view"];
type Row = View["rows"][number];
const url = "/api/admin/hosting/catalog";
const field =
  "min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm";
const primary =
  "rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50";
const filters = [
  "All",
  "Assigned",
  "Ready to add",
  "Existing servers only",
  "Disabled",
  "Needs attention",
];
function access(r: Row) {
  return !r.minimum
    ? "Unassigned"
    : r.availability === "disabled"
      ? "Disabled"
      : r.availability === "existing"
        ? "Saved servers"
        : !r.eligible
          ? "Unavailable"
          : r.coverage.filter((t) => includesPlan(r, t)).join(", ") ||
            "No matching package";
}
function issue(r: Row) {
  return (
    (!!r.minimum && (!r.eligible || access(r) === "No matching package")) ||
    !r.ready ||
    (r.saved > 0 && !r.minimum)
  );
}
function status(r: Row) {
  return !r.ready
    ? r.reason
    : !r.verified
      ? "Run a VPS startup test"
      : !r.visible
        ? "Edition hidden"
        : !r.published
          ? "Ready · " + r.publication
          : !r.rental
            ? "Unavailable for rentals"
            : "Ready";
}
export function ArenaCatalog({
  canManage,
  refresh,
  children,
}: {
  canManage: boolean;
  refresh: () => Promise<void>;
  children: ReactNode;
}) {
  const [view, setView] = useState<View>(),
    [changes, setChanges] = useState<Record<string, Selection>>({}),
    [confirmLostStarts, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [q, search] = useState(""),
    [filter, select] = useState("All"),
    [review, setReview] = useState(false),
    [collapsed, collapse] = useState<Record<string, boolean>>({});
  async function load() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw Error("Could not load hosting inventory.");
      setView(await res.json());
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, []);
  if (!view)
    return (
      <div role="status">
        {error || "Checking hosting inventory…"}
        {error && (
          <button className={field} onClick={load}>
            Retry
          </button>
        )}
      </div>
    );
  const rows = view.rows
    .map((r) => ({ ...r, ...changes[r.key] }))
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title) ||
        Number(!!a.edition) - Number(!!b.edition) ||
        a.name.localeCompare(b.name),
    );
  const changed = rows.filter((r) => {
    const o = view.rows.find((v) => v.key === r.key)!;
    return o.minimum !== r.minimum || o.availability !== r.availability;
  });
  const lost = changed
    .filter((r) => r.availability === "disabled")
    .reduce((n, r) => n + r.protectedCount, 0);
  const allowed = canManage && !busy && !view.stale && !view.conflicts.length;
  const included = (r: Row, p: (typeof plans)[number]) =>
    r.eligible &&
    r.availability === "available" &&
    r.coverage.includes(p) &&
    includesPlan(r, p);
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    if (
      ![r.title, r.key, r.name]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase())
    )
      continue;
    const matches =
      filter === "All" ||
      (filter === "Assigned" && r.minimum) ||
      (filter === "Ready to add" && r.eligible && !r.minimum) ||
      (filter === "Existing servers only" && r.availability === "existing") ||
      (filter === "Disabled" && r.minimum && r.availability === "disabled") ||
      (filter === "Needs attention" && issue(r)) ||
      plans.some((p) => p === filter && included(r, p));
    if (matches) groups.set(r.slug, [...(groups.get(r.slug) ?? []), r]);
  }
  const update = (
    r: Row,
    minimum: Selection["minimum"],
    availability: Selection["availability"],
  ) => {
    setReview(false);
    setConfirmed(false);
    setChanges({ ...changes, [r.key]: { key: r.key, minimum, availability } });
  };
  async function save(rollback = false) {
    if (!view || !allowed) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: view.token,
          rollback,
          changes: changed.map((r) => changes[r.key]),
          confirm: true,
          confirmLostStarts,
        }),
      });
      if (!res.ok) throw Error((await res.json()).error);
      setChanges({});
      setReview(false);
      await load();
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Subscription management</h2>
          <p className="text-sm text-muted-foreground">
            Higher plans include every lower plan. {view.region} ·{" "}
            {view.at ? new Date(view.at).toLocaleString() : "No VPS reading"}
          </p>
        </div>
        <button
          className={field}
          disabled={busy || !!changed.length}
          onClick={load}
        >
          Refresh
        </button>
      </div>
      <MachineReadinessPanel data={view.machines} canManage={canManage} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[...plans, "Needs attention"].map((p, i) => {
          const items = rows.filter((r) =>
            i === 3 ? issue(r) : included(r, plans[i]),
          );
          return (
            <button
              key={p}
              aria-pressed={filter === p}
              className={
                "rounded-xl border bg-card p-4 text-left " +
                (filter === p ? "border-primary" : "border-border")
              }
              onClick={() => select(filter === p ? "All" : p)}
            >
              <span className="block text-sm capitalize">{p}</span>
              <strong className="text-2xl">
                {new Set(items.map((r) => r.slug)).size} games
              </strong>
              <span className="block text-xs text-muted-foreground">
                {items.length} server options
              </span>
            </button>
          );
        })}
      </div>
      {!view.active && (
        <div className="rounded-lg border border-amber-500/40 p-4">
          <strong>Migration preview · current plans are unchanged</strong>
          <p>
            Review {view.differences.length} package differences before
            switching. Existing server access is preserved.
          </p>
        </div>
      )}
      {!!(view.eventIssues.length + view.rotationIssues.length) && (
        <details className="rounded-lg border border-border p-3 text-sm">
          <summary className="cursor-pointer">
            Community hosting · {view.rotationIssues.length} profiles to check ·{" "}
            {view.eventIssues.length} event issues
          </summary>
          <p className="my-2">
            Community and event eligibility is independent of paid plans.
          </p>
          {!!view.rotationIssues.length && (
            <Link className="underline" href="/admin/connect/game-servers">
              {view.rotationIssues.join(", ")}
            </Link>
          )}
          {view.eventIssues.map((message, i) => (
            <Link
              className="block underline"
              href="/admin/events?view=attention"
              key={i}
            >
              {message}
            </Link>
          ))}
        </details>
      )}
      {view.stale && (
        <p role="alert">VPS status unavailable. Saving is paused.</p>
      )}
      {!!view.conflicts.length && (
        <p role="alert">{view.conflicts.join(" · ")}</p>
      )}
      {view.rollback && canManage && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            Revision history and recovery
          </summary>
          <p className="my-2 break-all">
            Current revision {view.revision} · Previous {view.rollback.target}
          </p>
          {view.rollback.blocked.length ? (
            <p>
              Rollback blocked. These servers would lose access:{" "}
              {view.rollback.blocked.join(", ")}
            </p>
          ) : (
            <button
              className={field}
              disabled={!allowed || !!changed.length}
              onClick={() => {
                if (
                  confirm(
                    "Restore the previous catalog assignments? This replaces all changes in the current revision.",
                  )
                )
                  void save(true);
              }}
            >
              Restore previous catalog
            </button>
          )}
        </details>
      )}
      <details>
        <summary className="cursor-pointer text-sm text-primary">
          Resource planning
        </summary>
        {children}
      </details>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Search games"
          placeholder="Search games and editions"
          className={field + " grow"}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Filter options"
          className={field}
          value={filter}
          onChange={(e) => select(e.target.value)}
        >
          {[...filters, ...plans].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border bg-card">
        <div className="hidden grid-cols-[2fr_1fr_1.4fr_1fr_1fr] gap-3 p-3 text-xs text-muted-foreground lg:grid">
          {[
            "Game / edition",
            "Minimum plan",
            "Availability",
            "Server status",
            "Customer access",
          ].map((v) => (
            <span key={v}>{v}</span>
          ))}
        </div>
        {!groups.size && <p className="p-4">No matching games.</p>}
        {Array.from(groups, ([slug, items]) => (
          <div key={slug}>
            {items.some((i) => i.edition) && (
              <button
                className="w-full bg-secondary/40 p-3 text-left text-sm font-semibold"
                aria-expanded={!!q || !collapsed[slug]}
                onClick={() =>
                  collapse({ ...collapsed, [slug]: !collapsed[slug] })
                }
              >
                {collapsed[slug] && !q ? "▸" : "▾"} {items[0].title} ·{" "}
                {items.length} options{" "}
                {new Set(items.map((r) => r.minimum)).size > 1
                  ? "· Mixed plans"
                  : ""}
              </button>
            )}
            {(q || !collapsed[slug]) &&
              items.map((r) => (
                <div
                  key={r.key}
                  className="grid items-center gap-3 border-t border-border/40 p-3 text-sm lg:grid-cols-[2fr_1fr_1.4fr_1fr_1fr]"
                >
                  <details>
                    <summary className="cursor-pointer font-semibold">
                      {r.edition ? r.name : r.title}
                    </summary>
                    <div className="mt-2 space-y-1 break-words text-xs text-muted-foreground">
                      <p>
                        {r.recipe} · {r.version || "Version unknown"}
                      </p>
                      <p>
                        {r.testLabel}{" "}
                        {r.testedAt && new Date(r.testedAt).toLocaleString()}
                      </p>
                      <p>
                        {r.saved} saved · {r.running} running ·{" "}
                        {r.protectedCount} entitled
                      </p>
                      <p>
                        {r.cap
                          ? "Slot cap enforced"
                          : "No enforced cap · stops after 30 minutes idle"}{" "}
                        · {r.maxPlayers || "Unknown"} game maximum
                      </p>
                      <p>
                        {r.samples
                          ? r.cpu +
                            " CPU · " +
                            Math.round(r.ram / 1048576) +
                            " MB · " +
                            r.samples +
                            " samples"
                          : "Awaiting load measurements"}
                      </p>
                      {r.regions.map((v) => (
                        <p key={v}>{v}</p>
                      ))}
                      <Link
                        className="block text-primary"
                        href={"/admin/games/" + r.slug + "/status"}
                      >
                        Integration status
                      </Link>
                      <Link
                        className="text-primary"
                        href={
                          "/admin/connect/game-servers?game=" +
                          encodeURIComponent(r.recipe)
                        }
                      >
                        VPS tests
                      </Link>
                    </div>
                  </details>
                  <select
                    className={field}
                    disabled={
                      !allowed || !view.active || (!r.eligible && !r.minimum)
                    }
                    aria-label={"Minimum plan for " + r.key}
                    value={r.minimum || ""}
                    onChange={(e) =>
                      update(
                        r,
                        (e.target.value as Selection["minimum"]) || null,
                        !e.target.value
                          ? "disabled"
                          : !r.minimum
                            ? "available"
                            : r.availability,
                      )
                    }
                  >
                    <option value="" disabled={r.protectedCount > 0}>
                      Unassigned
                    </option>
                    {plans.map((p) => (
                      <option key={p} value={p}>
                        {p[0].toUpperCase() + p.slice(1)}
                      </option>
                    ))}
                  </select>
                  {r.minimum ? (
                    <select
                      className={field}
                      disabled={!allowed || !view.active}
                      aria-label={"Availability for " + r.key}
                      value={r.availability}
                      onChange={(e) =>
                        update(
                          r,
                          r.minimum,
                          e.target.value as Selection["availability"],
                        )
                      }
                    >
                      <option value="available" disabled={!r.eligible}>
                        Available
                      </option>
                      <option value="existing">Existing servers only</option>
                      <option value="disabled">Disabled</option>
                    </select>
                  ) : (
                    <span>—</span>
                  )}
                  <span
                    className={
                      r.eligible ? "text-emerald-500" : "text-amber-500"
                    }
                  >
                    {status(r)}
                  </span>
                  <span className="capitalize">{access(r)}</span>
                </div>
              ))}
          </div>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {canManage && (!view.active || !!changed.length) && (
        <div className="sticky bottom-2 z-10 max-h-[55vh] space-y-3 overflow-auto rounded-xl border border-border bg-card p-4 shadow-xl">
          {review && (
            <>
              <h3 className="font-bold">Confirm access changes</h3>
              {!!lost && (
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={confirmLostStarts}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  I understand that {lost} saved servers will lose restart
                  access. Running games will continue.
                </label>
              )}
              {changed.length > 0 &&
                plans.map((p) => {
                  const count = (list: Row[]) =>
                    new Set(
                      list.filter((r) => included(r, p)).map((r) => r.slug),
                    ).size;
                  return (
                    <p key={p} className="capitalize">
                      {p} · {count(view.rows)} → {count(rows)} games
                    </p>
                  );
                })}
              {view.differences.map((d) => (
                <p key={d} className="text-sm">
                  {d}
                </p>
              ))}
              {changed.map((r) => {
                const old = view.rows.find((v) => v.key === r.key)!;
                return (
                  <p key={r.key}>
                    {r.key} · {old.minimum || "Unassigned"} ({access(old)}) →{" "}
                    {r.minimum || "Unassigned"} ({access(r)}) · {r.saved} saved.{" "}
                    {r.availability === "disabled"
                      ? "Restart access will be removed."
                      : "Existing starts preserved."}
                  </p>
                );
              })}
            </>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <span className="grow">
              {view.active
                ? changed.length + " changes"
                : "Preview · no changes saved"}
            </span>
            <button
              className={field}
              disabled={busy}
              onClick={() => {
                setChanges({});
                setReview(false);
              }}
            >
              Discard
            </button>
            <button
              className={primary}
              disabled={!allowed || (review && lost > 0 && !confirmLostStarts)}
              onClick={() => (review ? save() : setReview(true))}
            >
              {review
                ? view.active
                  ? "Confirm and save"
                  : "Activate reviewed catalog"
                : "Review changes"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
