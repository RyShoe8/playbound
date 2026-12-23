"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ChevronDown, Download } from "@/components/icons";
import { PreparedGameReport, PackageDetails } from "./PreparedGameReport";
import type { LocalReport } from "@/lib/selfHosted/localReport";
import type { MachineReadiness } from "@/lib/selfHosted/machineReadiness";
import { countServerOptions } from "@/lib/catalogCounts";
import { plans } from "@/lib/dedicatedHosting/arenaPolicy";
import {
  access,
  hostingRows,
  hostingCsv,
  included,
  issue,
  status,
  type ArenaRow,
} from "@/lib/dedicatedHosting/hostingTable";

const workflow = "https://github.com/RyShoe8/playbound/actions";
const labels = {
  passed: "Passed",
  failed: "Failed",
  stale: "Retest build",
  untested: "Untested",
  missing: "Files missing",
};
const field =
  "rounded-lg border border-border bg-background px-3 py-2 text-sm min-w-0";
const arenaFilters = [
  "Assigned",
  "Ready to add",
  "Existing servers only",
  "Disabled",
  "Needs attention",
];
const machineFilters = [
  "Ubuntu installer",
  "Windows installer",
  "Requires preparation",
  "Windows unavailable",
  "Windows trial",
  "Release required",
  "Check mapping",
  "Tests outstanding",
  "Failed checks",
];

export function MachineReadinessPanel({
  data,
  canManage,
  arena = [],
  controls,
  children,
  preview,
}: {
  data: MachineReadiness;
  canManage: boolean;
  arena?: ArenaRow[];
  controls?: (row: ArenaRow) => ReactNode;
  children?: ReactNode;
  preview?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [expanded, expand] = useState("");
  const [snapshot, setSnapshot] = useState<LocalReport | null>(null);
  const report = canManage ? snapshot : null;
  const rows = hostingRows(arena, data.rows);
  function matches(
    { arena: a, machine: m }: (typeof rows)[number],
    value: string,
  ) {
    if (value === "All") return true;
    if (
      a &&
      ((value === "Assigned" && a.minimum) ||
        (value === "Ready to add" && a.eligible && !a.minimum) ||
        (value === "Existing servers only" && a.availability === "existing") ||
        (value === "Disabled" && a.minimum && a.availability === "disabled") ||
        (value === "Needs attention" && issue(a)) ||
        plans.some((p) => p === value && included(a, p)))
    )
      return true;
    return (
      !!m &&
      ((value === "In report" && !!report?.entries.has(m.id)) ||
        (value === "Report issues" && !!report?.entries.get(m.id)?.blocked) ||
        (value === "Ubuntu installer" && m.ubuntu === "Installer") ||
        (value === "Windows installer" && m.windows === "Installer") ||
        (value === "Requires preparation" &&
          (m.ubuntu !== "Installer" || m.windows === "Owner files")) ||
        (value === "Release required" && m.windows === "Release required") ||
        (value === "Windows unavailable" && m.windows === "Unavailable") ||
        (value === "Windows trial" && m.windows === "Trial") ||
        (value === "Check mapping" && !m.mapped) ||
        (value === "Tests outstanding" &&
          m.tests.some((t) => t && t !== "passed")) ||
        (value === "Failed checks" &&
          m.tests.some((t) => t === "failed" || t === "missing")))
    );
  }
  const filtered = rows.filter(
    (r) =>
      matches(r, filter) &&
      [
        r.title,
        r.name,
        r.slug,
        r.key,
        r.arena?.recipe,
        r.machine?.title,
        r.machine?.recipe,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const counts = countServerOptions(filtered);
  function download() {
    const csv = hostingCsv(
      filtered,
      data.runs.map((run) => run.image),
    );
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = preview ? "hosting-preview.csv" : "hosting-coverage.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {["All", ...plans, "Ubuntu installer", "Windows installer"].map(
          (value) => {
            const count = countServerOptions(
              rows.filter((r) => matches(r, value)),
            );
            return (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                className="rounded-xl border border-border bg-card px-3 py-2.5 text-left hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/10"
                onClick={() => {
                  setFilter(filter === value ? "All" : value);
                  setSearch("");
                }}
              >
                <span className="block text-xs font-semibold capitalize text-muted-foreground">
                  {value === "All"
                    ? "All products"
                    : value.includes("installer")
                      ? value
                      : "Arena " + value}
                </span>
                <strong className="text-xl tabular-nums">
                  {count.gameCount}
                </strong>{" "}
                games
                <span className="block text-xs text-muted-foreground">
                  {count.serverChoiceCount} options
                </span>
              </button>
            );
          },
        )}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            className={field + " flex-1 basis-56"}
            placeholder="Find a game, edition or recipe"
            aria-label="Search games"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className={field + " max-w-full"}
            aria-label="Filter options"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="All">All products</option>
            <optgroup label="Arena">
              {[...plans, ...arenaFilters].map((v) => (
                <option key={v} value={v}>
                  {v[0].toUpperCase() + v.slice(1)}
                </option>
              ))}
            </optgroup>
            <optgroup label="Forge & Orbit">
              {[
                ...machineFilters,
                ...(report ? ["In report", "Report issues"] : []),
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </optgroup>
          </select>
          <button
            type="button"
            className={field + " hover:bg-secondary disabled:opacity-50"}
            onClick={download}
            disabled={!filtered.length}
          >
            <Download className="mr-1 inline size-4" aria-hidden />
            Export CSV
          </button>
        </div>
        <p className="text-xs text-muted-foreground" role="status">
          {preview && "Preview · "}
          {counts.gameCount} games · {counts.serverChoiceCount} server options ·{" "}
          {counts.editionCount} editions. Select a row for settings and tests.
        </p>
      </div>
      <div
        className="max-h-[65vh] overflow-auto rounded-xl border border-border bg-card"
        tabIndex={0}
        role="region"
        aria-label="Hosting comparison"
      >
        <table
          className="w-full min-w-[680px] text-left text-sm"
          aria-label="Game and edition hosting options"
        >
          <thead className="sticky top-0 z-10 bg-secondary text-xs">
            <tr>
              {[
                "Game / edition",
                "Arena access",
                "VPS status",
                "Ubuntu",
                "Windows",
              ].map((label, i) => (
                <th key={label} className="px-3 py-2.5" scope="col">
                  {label}
                  {i >= 3 && (
                    <span className="block font-normal text-muted-foreground">
                      Forge &amp; Orbit
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(
              ({ key, title, slug, name, arena: a, machine: m }, i) => {
                const open = expanded === key;
                const first = filtered[i - 1]?.slug !== slug;
                const entry = m && report?.entries.get(m.id);
                return (
                  <Fragment key={key}>
                    <tr
                      className={
                        "cursor-pointer border-t hover:bg-secondary/50 " +
                        (first ? "border-border" : "border-border/40") +
                        (open ? " bg-primary/10" : "")
                      }
                      onClick={() => expand(open ? "" : key)}
                    >
                      <th scope="row" className="px-3 py-2.5">
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 text-left"
                          aria-expanded={open}
                          aria-label={title + " · " + name}
                        >
                          <ChevronDown
                            aria-hidden
                            className={
                              "size-4 shrink-0 text-muted-foreground " +
                              (open ? "" : "-rotate-90")
                            }
                          />
                          <span>
                            {first ? (
                              title
                            ) : (
                              <span className="sr-only">{title}</span>
                            )}
                            {(!first || !key.endsWith(":base")) && (
                              <span className="block pl-2 text-xs font-normal text-muted-foreground">
                                ↳ {name}
                              </span>
                            )}
                            {entry && (
                              <span className="block text-xs">
                                {entry.label}
                              </span>
                            )}
                          </span>
                        </button>
                      </th>
                      <td className="px-3 py-2 capitalize">
                        {a ? access(a) : "No Arena entry"}
                      </td>
                      <td className="px-3 py-2">
                        {a ? (
                          <span
                            className={
                              a.eligible
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-700 dark:text-amber-400"
                            }
                          >
                            {status(a)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {m?.ubuntu ?? "—"}
                        {m && !m.mapped && (
                          <span className="block text-xs text-amber-600">
                            Check mapping
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">{m?.windows ?? "—"}</td>
                    </tr>
                    {open && (
                      <tr>
                        <td colSpan={5} className="bg-secondary/30 p-4">
                          {a && controls?.(a)}
                          {m && (
                            <div className="mt-2 space-y-1 border-t border-border pt-3 text-sm">
                              <strong>Forge &amp; Orbit · {m.title}</strong>
                              <p>
                                {m.id} · {m.arena}
                                {!m.published && " · Unpublished"}
                              </p>
                              {m.windowsCheck && (
                                <p className="text-amber-700 dark:text-amber-400">
                                  {m.windowsCheck}
                                </p>
                              )}
                              {entry && (
                                <p>
                                  {entry.label} · {entry.next}
                                </p>
                              )}
                              <div className="flex flex-wrap gap-4 text-xs">
                                {m.tests.map(
                                  (result, i) =>
                                    result && (
                                      <span key={i}>
                                        {data.runs[i].image} · {labels[result]}
                                      </span>
                                    ),
                                )}
                              </div>
                              {canManage && <PackageDetails id={m.id} />}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              },
            )}
          </tbody>
        </table>
        {!filtered.length && (
          <p className="p-4">
            No matching options.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setFilter("All");
                setSearch("");
              }}
            >
              Clear filters
            </button>
          </p>
        )}
      </div>
      <div className="divide-y divide-border rounded-xl border border-border bg-card px-4 text-sm">
        <details className="py-3">
          <summary className="cursor-pointer font-semibold">
            Forge &amp; Orbit · Machine tests and reports
          </summary>
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap gap-2">
              {(["forge", "orbit"] as const).map((product) => (
                <span
                  key={product}
                  className="rounded-lg bg-secondary px-3 py-2"
                >
                  <strong className="capitalize">{product}</strong> · Enrollment{" "}
                  {data[product] ? "enabled" : "closed"}
                </span>
              ))}
              <span className="rounded-lg bg-secondary px-3 py-2">
                Windows ·{" "}
                {data.windowsSigned
                  ? "Signed package configured"
                  : "Signed service required"}
              </span>
            </div>
            <p className="text-muted-foreground">
              Forge and Orbit share the host installer. Tests check local rooms
              on clean machines. Orbit still needs a cloud connection test. Each
              paired machine reports its own installed games. “Release required”
              means the signed Windows service does not include that import yet.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {data.runs.map(({ image, run, date, stale }, i) => (
                <div
                  className="rounded-lg border border-border p-3"
                  key={image}
                >
                  <strong>{image}</strong>
                  <p>
                    {data.rows.filter((r) => r.tests[i] === "passed").length} of{" "}
                    {data.rows.filter((r) => r.tests[i] !== null).length}{" "}
                    options passed
                  </p>
                  {run ? (
                    <a
                      className="text-primary underline"
                      href={workflow + "/runs/" + run}
                    >
                      {stale ? "Build changed · retest" : date?.slice(0, 10)} ·
                      View run
                    </a>
                  ) : (
                    <span className="text-muted-foreground">
                      No results imported
                    </span>
                  )}
                </div>
              ))}
            </div>
            {canManage && (
              <PreparedGameReport
                report={report}
                onChange={(value) => {
                  setSnapshot(value);
                  setSearch("");
                  setFilter(value ? "In report" : "All");
                }}
              />
            )}
            {canManage && (
              <a
                className="text-primary underline"
                href={workflow + "/workflows/self-hosted-qualification.yml"}
              >
                Open qualification workflow ↗
              </a>
            )}
          </div>
        </details>
        {children}
      </div>
    </>
  );
}
