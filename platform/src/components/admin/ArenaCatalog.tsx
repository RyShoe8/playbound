"use client";
import { useCallback, useState, useEffect, type ReactNode } from "react";
import { countServerOptions } from "@/lib/catalogCounts";
import { access, included } from "@/lib/dedicatedHosting/hostingTable";
import Link from "next/link";
import { MachineReadinessPanel } from "./MachineReadinessPanel";
import { plans, type Selection } from "@/lib/dedicatedHosting/arenaPolicy";
import type { arenaAudit } from "@/lib/dedicatedHosting/arenaAudit";
type View = Awaited<ReturnType<typeof arenaAudit>>["view"];
type Row = View["rows"][number];
const url = "/api/admin/hosting/catalog";
const field =
  "min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm";
const primary =
  "rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50";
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
  const [review, setReview] = useState(false);
  const [notice, setNotice] = useState("");
  const load = useCallback(
    async (manual = false) => {
      setNotice(manual ? "Refreshing hosting inventory…" : "");
      setBusy(true);
      setError("");
      try {
        const res = await fetch(url, {
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        });
        if (!res.ok) throw Error("Could not load hosting inventory.");
        const next: View = await res.json();
        setView(next);
        if (manual) {
          try {
            await refresh();
          } catch {
            throw Error(
              "Games refreshed. Resource planning data could not be refreshed.",
            );
          }
        }
        setNotice(
          manual ? "Refreshed at " + new Date().toLocaleTimeString() : "",
        );
      } catch (e) {
        setNotice("");
        setError(
          e instanceof Error ? e.message : "Could not load hosting data.",
        );
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );
  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);
  if (!view)
    return (
      <div role="status">
        {error || "Checking hosting inventory…"}
        {error && (
          <button className={field} onClick={() => void load()}>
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
      setConfirmed(false);
      await load(true);
    } catch (e) {
      setNotice("");
      setError(e instanceof Error ? e.message : "Could not load hosting data.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Hosting by game</h2>
          <p className="text-sm text-muted-foreground">
            Arena tiers include lower tiers. Forge and Orbit share installers.
            Counts include unpublished games in the full inventory. Arena totals
            show options for new servers. {view.region} ·{" "}
            {view.at ? new Date(view.at).toLocaleString() : "No VPS reading"}
          </p>
        </div>
        <button
          className={field}
          disabled={busy || !!changed.length}
          type="button"
          onClick={() => void load(true)}
        >
          {busy ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      <div aria-live="polite" className="text-sm">
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : (
          notice
        )}
        {!!changed.length && (
          <p>Save or discard your changes before refreshing.</p>
        )}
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
      {view.stale && (
        <p role="alert">VPS status unavailable. Saving is paused.</p>
      )}
      {!!view.conflicts.length && (
        <p role="alert">{view.conflicts.join(" · ")}</p>
      )}
      <MachineReadinessPanel
        data={view.machines}
        arena={rows}
        preview={!view.active || !!changed.length}
        canManage={canManage}
        controls={(r) => (
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <strong>
                Arena · {r.title} · {r.name}
              </strong>
              <div className="mt-2 space-y-1 break-words text-xs text-muted-foreground">
                <p>
                  {r.recipe} · {r.version || "Version unknown"}
                </p>
                <p>
                  {r.testLabel}{" "}
                  {r.testedAt && new Date(r.testedAt).toLocaleString()}
                </p>
                <p>
                  {r.saved} saved · {r.running} running · {r.protectedCount}{" "}
                  entitled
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
            </div>
            <div className="grid content-start gap-2">
              <span>Minimum plan</span>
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
              <span>Availability</span>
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
            </div>
          </div>
        )}
      >
        {!!(view.eventIssues.length + view.rotationIssues.length) && (
          <details className="rounded-lg border border-border p-3 text-sm">
            <summary className="cursor-pointer">
              Community hosting · {view.rotationIssues.length} profiles to check
              · {view.eventIssues.length} event issues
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
        <details className="py-3">
          <summary className="cursor-pointer text-sm text-primary">
            Resource planning
          </summary>
          {children}
        </details>
      </MachineReadinessPanel>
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
                    countServerOptions(list.filter((r) => included(r, p)))
                      .gameCount;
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
                setConfirmed(false);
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
