"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  artworkCsv,
  measurement,
  reviewKey,
  type ArtworkDecision,
  type ArtworkDecisions,
  type ArtworkRole,
  artworkPriority,
  repeatedArtwork,
  canMeasure,
  rowArtworkCheck,
  reviewBatch,
  type ArtworkRow,
  type Measurement,
  type Measurements,
} from "@/lib/admin/artwork";
import { ArtworkPreview } from "./ArtworkPreview";

type Report = { rows: ArtworkRow[]; asOf: string };
const control =
  "rounded-lg border border-border bg-secondary px-3 py-2 text-sm font-semibold disabled:opacity-60";

function measure(src: string, signal: AbortSignal): Promise<Measurement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => finish({ error: "Timed out" }), 12000);
    function cancel() {
      finish(null);
    }
    function finish(value: Measurement | null) {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      img.onload = img.onerror = null;
      img.removeAttribute("src");
      resolve(value);
    }
    img.referrerPolicy = "no-referrer";
    img.onload = () => finish({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => finish({ error: "Load failed" });
    signal.addEventListener("abort", cancel, { once: true });
    img.src = src;
  });
}

function save(report: Report, sizes: Measurements, decisions: ArtworkDecisions) {
  const current = new Set(report.rows.flatMap(row => [reviewKey(row, "wide"), reviewKey(row, "cover")]));
  const data = {
    asOf: report.asOf,
    usageRights: "Reviewer notes only. Verify permission before replacing artwork.",
    reviews: Object.entries(decisions).map(([key, review]) => ({ ...review, current: current.has(key) })),
    rows: report.rows.map((row) => ({
      ...row,
      wideCheck: rowArtworkCheck(row, "wide", sizes),
      posterCheck: rowArtworkCheck(row, "cover", sizes),
    })),
    measurements: sizes,
  };
  download(report.asOf, JSON.stringify(data, null, 2), "json");
}

function download(asOf: string, text: string, format: "csv" | "json") {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(
    new Blob([text], { type: format === "csv" ? "text/csv;charset=utf-8" : "application/json" }),
  );
  anchor.download = "playbound-artwork-" + asOf.slice(0, 10) + "." + format;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

export function ArtworkInventory() {
  const [preview, setPreview] = useState<{ row: ArtworkRow; role: ArtworkRole; url: string | null; size?: Measurement }>();
  const [decisions, setDecisions] = useState<ArtworkDecisions>({});
  const selectedKey = preview && reviewKey(preview.row, preview.role);
  const [compare, setCompare] = useState<ArtworkRow>();
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sizes, setSizes] = useState<Measurements>({});
  const [filter, setFilter] = useState("Published");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(25);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  async function load() {
    const task = new AbortController();
    current.current = task;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/artwork", { cache: "no-store", signal: task.signal });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (!Array.isArray(result.rows)) throw Error();
      if (!task.signal.aborted) {
        setPreview(undefined);
        setCompare(undefined);
        setReport(result);
        setSizes({});
        setLimit(25);
      }
    } catch {
      if (!task.signal.aborted) setError("Couldn’t read the catalog. Check access and retry.");
    } finally {
      setBusy(false);
    }
  }

  const rows = report?.rows || [];
  const published = rows.filter((r) => r.public);
  const duplicate = repeatedArtwork(published);
  const matches = rows.filter((row) => {
    if (row.public !== (filter !== "Other records")) return false;
    if (
      query.trim() &&
      !(row.title + " " + row.gameSlug + " " + (row.editionSlug || ""))
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
      return false;
    if (filter === "Reviewed") return !!(decisions[reviewKey(row, "wide")] || decisions[reviewKey(row, "cover")]);
    if (filter === "Review queue") return !!artworkPriority(row, sizes);
    if (filter === "Linked") return !!row.linked;
    if (filter === "No linked wide art") return !row.linked?.wide;
    if (filter === "Inherited") return row.source === "Inherited";
    if (filter === "Shared URL")
      return [row.wide, row.cover].some((src) => src && (duplicate.get(src) || 0) > 1);
    if (filter === "Missing") return !row.cover || !row.wide;
    if (filter === "Below 1080p") return ["Below 720p", "720p"].includes(rowArtworkCheck(row, "wide", sizes));
    if (filter === "Small posters") return rowArtworkCheck(row, "cover", sizes) === "Below poster target";
    if (filter === "Manual review")
      return (
        rowArtworkCheck(row, "wide", sizes) === "Manual review" ||
        rowArtworkCheck(row, "cover", sizes) === "Manual review"
      );
    if (filter === "Catalog fallback")
      return row.source === "Catalog fallback" || row.kind === "Fallback edition";
    if (filter === "Load issues")
      return [row.cover, row.wide].some((url) => url && Object.hasOwn(sizes, url) && "error" in sizes[url]);
    return true;
  });
  if (filter === "Review queue") {
    matches.sort((a, b) => artworkPriority(a, sizes)!.rank - artworkPriority(b, sizes)!.rank || b.installs - a.installs);
  }
  const batch = reviewBatch(matches, sizes);
  async function check() {
    const task = new AbortController();
    current.current = task;
    setBusy(true);
    try {
      for (const url of batch) {
        if (task.signal.aborted) break;
        const result = await measure(url, task.signal);
        if (result) setSizes((old) => ({ ...old, [url]: result }));
      }
    } finally {
      setBusy(false);
    }
  }
  function dimensions(row: ArtworkRow, role: "wide" | "cover") {
    const url = row[role];
    const original = role === "wide" ? row.linked?.wide : row.linked?.poster;
    const active = preview?.row === row && preview.role === role;
    const decision = decisions[reviewKey(row, role)];
    const available = !!url && canMeasure(url, original?.url === url);
    const action = available ? "Preview" : "Review";
    const value = url && Object.hasOwn(sizes, url) && sizes[url];
    return (
      <>
        {value && "width" in value && (
          <span className="block font-semibold tabular-nums">
            {value.width} × {value.height}
          </span>
        )}
        {!value && original && original.url === url && (
          <a href={original.url} target="_blank" rel="noreferrer" className="block underline tabular-nums">
            {original.width} × {original.height} at review
          </a>
        )}
        <span>{rowArtworkCheck(row, role, sizes)}</span>
        {row.public && url && (duplicate.get(url) || 0) > 1 && (
          <span className="block text-muted-foreground">Used by {duplicate.get(url)} entries</span>
        )}
        {decision && <span className="block font-medium text-primary">{decision.decision} · {decision.permission}</span>}
        <button
            type="button"
            className="block py-1 font-semibold text-primary underline"
            aria-expanded={active}
            aria-label={
              (active ? "Close " + action.toLowerCase() : action) +
              (role === "wide" ? " wide" : " poster") +
              " art for " +
              row.title
            }
            onClick={() => {
              setCompare(undefined);
              setPreview(active ? undefined : { row, role, url: available ? url : null });
            }}
          >
            {active ? "Close " + action.toLowerCase() : action}
        </button>
      </>
    );
  }

  return (
    <details
      className="rounded-xl border border-border bg-card/60 p-4"
      onToggle={(event) => {
        if (event.currentTarget.open && !report && !busy) void load();
        if (!event.currentTarget.open) {
          current.current?.abort();
          setPreview(undefined);
        }
      }}
    >
      <summary className="cursor-pointer font-bold">Game and edition artwork</summary>
      {error && (
        <p role="alert" className="my-3 text-sm">
          {error}
        </p>
      )}
      {!report &&
        (busy ? (
          <p role="status">Reading catalog…</p>
        ) : (
          <button className={control} onClick={load}>
            Retry
          </button>
        ))}
      {report && (
        <div className="mt-3 space-y-3 text-sm">
          <p className="text-muted-foreground">
            Published games and public builds, including virtual editions. Compare poster and launch
            candidates against 1200 × 1800 and 2560 × 1440. Verify the subject and usage rights in the editor
            before replacing art.
          </p>
          <div className="flex flex-wrap gap-2">
            {[
              "Published",
              "Review queue",
              "Reviewed",
              "Linked",
              "No linked wide art",
              "Inherited",
              "Shared URL",
              "Missing",
              "Below 1080p",
              "Small posters",
              "Manual review",
              "Catalog fallback",
              "Load issues",
              "Other records",
            ].map((name) => (
              <button
                key={name}
                disabled={busy}
                aria-pressed={filter === name}
                className={control + " aria-pressed:border-primary aria-pressed:text-primary"}
                onClick={() => {
                  setPreview(undefined);
                  setFilter(name);
                  setLimit(25);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              disabled={busy}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 sm:max-w-xs"
              value={query}
              onChange={(e) => {
                setPreview(undefined);
                setQuery(e.target.value);
                setLimit(25);
              }}
              aria-label="Search artwork"
              placeholder="Game, edition or slug"
            />
            {busy ? (
              <button className={control} onClick={() => current.current?.abort()}>
                Stop
              </button>
            ) : (
              <button disabled={!batch.length} className={control} onClick={check}>
                {batch.length
                  ? "Check next " + batch.length + (batch.length === 1 ? " image" : " images")
                  : "No more automatic checks"}
              </button>
            )}
            <button className={control} disabled={busy} onClick={load}>
              Refresh inventory
            </button>
            <button
              className={control}
              disabled={busy || !matches.length}
              onClick={() => download(report.asOf, artworkCsv(matches, sizes, decisions), "csv")}
            >
              Export matches as CSV
            </button>
            <button className={control} disabled={busy} onClick={() => save(report, sizes, decisions)}>
              Export all as JSON
            </button>
          </div>
          <p role="status">
            {published.length} published entries · {published.filter((r) => r.linked).length} linked ·{" "}
            {rows.length - published.length} other records · {matches.length} matching ·{" "}
            {Object.keys(sizes).length} distinct images checked
          </p>
          <p className="text-xs text-muted-foreground">
            Review dimensions come from the last source check. Checks load original images one at a time.
            Other hosts and signed links need manual review. CSV includes current matches. Export JSON before
            leaving this page to keep all {Object.keys(decisions).length} review notes, including older sources.
            Notes stay in this tab and never change the catalog.
          </p>
          <div className="overflow-auto max-h-96">
            <table aria-label="Catalog artwork review" className="w-full min-w-[660px] text-left text-xs">
              <thead className="sticky top-0 bg-card">
                <tr>
                  {["Game or edition", "Wide source", "Launch crop", "Poster", "Review"].map((h) => (
                    <th key={h} className="p-2">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matches.slice(0, limit).map((r) => (
                  <Fragment key={r.editor + "|" + r.kind + "|" + r.editionSlug}>
                    <tr className="border-t border-border">
                      <td className="max-w-xs p-2">
                        <strong>{r.title}</strong>
                        <p className="text-muted-foreground">
                          {r.kind} · {r.status}
                        </p>
                      </td>
                      <td className="p-2">
                        {r.source}
                        {r.linked && (
                          <span className="block text-muted-foreground">
                            {r.linked.source} {r.linked.product}
                            {r.linked.logo && (
                              <a className="block underline" href={r.linked.logo.url} target="_blank" rel="noreferrer">
                                Logo · {r.linked.logo.width} × {r.linked.logo.height}
                              </a>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="p-2">{dimensions(r, "wide")}</td>
                      <td className="p-2">{dimensions(r, "cover")}</td>
                      <td className="p-2">
                        {filter === "Review queue" && (
                          <span className="block">{artworkPriority(r, sizes)?.reason} · {r.installs} game installs</span>
                        )}
                        <Link prefetch={false} className="text-primary underline" href={r.editor}>
                          Review<span className="sr-only"> {r.title}</span>
                        </Link>
                      </td>
                    </tr>
                    {preview?.row === r && selectedKey && (
                      <tr>
                        <td colSpan={5}>
                          {preview.url && <ArtworkPreview key={preview.url} src={preview.url} onSize={size => setPreview(current => current === preview ? { ...current, size } : current)} />}
                          {preview.url && preview.role === "wide" && r.firstShot && r.firstShot !== preview.url && canMeasure(r.firstShot) && (
                            <>
                              <button type="button" className={control} aria-expanded={compare === r}
                                onClick={() => setCompare(compare === r ? undefined : r)}>
                                Compare first screenshot
                              </button>
                              {compare === r && <ArtworkPreview src={r.firstShot} />}
                            </>
                          )}
                          <ReviewNotes key={selectedKey} row={r} role={preview.role} dimensions={preview.size || measurement(r, preview.role, sizes)}
                            value={decisions[selectedKey]} onSave={value => setDecisions(previous => {
                              const updated = { ...previous };
                              if (value) updated[selectedKey] = value;
                              else delete updated[selectedKey];
                              return updated;
                            })} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
            {!matches.length && <p className="p-3">No matching artwork records.</p>}
            {limit < matches.length && (
              <button className={control} onClick={() => setLimit(limit + 25)}>
                Show more
              </button>
            )}
          </div>
        </div>
      )}
    </details>
  );
}

function ReviewNotes({ row, role, dimensions, value, onSave }: {
  row: ArtworkRow;
  role: ArtworkRole;
  dimensions?: Measurement;
  value?: ArtworkDecision;
  onSave: (value?: ArtworkDecision) => void;
}) {
  const [decision, setDecision] = useState<ArtworkDecision["decision"]>(value?.decision || "Needs source");
  const [permission, setPermission] = useState<ArtworkDecision["permission"]>(value?.permission || "Unverified");
  const [source, setSource] = useState(value?.source || "");
  const [notes, setNotes] = useState(value?.notes || "");
  const changed = !value || decision !== value.decision || permission !== value.permission ||
    notes !== value.notes || source !== value.source;
  const field = control + " block w-full mt-1 font-normal";
  return (
    <fieldset className="my-3 space-y-3 rounded-lg border border-border p-3 text-sm">
      <legend className="px-1 font-semibold">{row.title} · {role === "wide" ? "Wide" : "Poster"} review</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Decision
          <select className={field} value={decision} onChange={e => setDecision(e.target.value as ArtworkDecision["decision"])}>
            <option>Needs source</option><option disabled={!row[role]}>Keep</option><option>Replace</option>
          </select>
        </label>
        <label>Usage permission
          <select className={field} value={permission} onChange={e => setPermission(e.target.value as ArtworkDecision["permission"])}>
            <option>Unverified</option><option>Confirmed</option><option>Restricted</option>
          </select>
        </label>
      </div>
      <label className="block">Source or replacement reference
        <input className={field} value={source} maxLength={1200} onChange={e => setSource(e.target.value)}
          placeholder="Publisher page, project link or rights reference" />
      </label>
      <label className="block">Preview notes
        <textarea className={field} rows={2} value={notes} maxLength={1200} onChange={e => setNotes(e.target.value)}
          placeholder="Which crops work? Note clipping, contrast or edition mismatches." />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={control}
          disabled={!changed || !notes.trim() || ((decision === "Replace" || permission === "Confirmed") && !source.trim())}
          onClick={() => onSave({
            title: row.title, gameSlug: row.gameSlug, editionSlug: row.editionSlug, kind: row.kind,
            original: row[role], role, dimensions,
            decision, permission, source, notes, reviewedAt: new Date().toISOString(),
          })}>Save review</button>
        <span className="text-xs text-muted-foreground" role="status">
          {!changed ? "Saved in this tab" : !notes.trim() ? "Add a preview note." :
            (decision === "Replace" || permission === "Confirmed") && !source.trim() ? "Add the source reference." : "Unsaved changes"}
        </span>
        {value && <button type="button" className="underline" onClick={() => onSave()}>Remove review</button>}
      </div>
    </fieldset>
  );
}
