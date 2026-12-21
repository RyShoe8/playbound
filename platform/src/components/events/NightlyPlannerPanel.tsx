"use client";

import { useEffect, useState } from "react";
import type { NightlyScheduleConfig } from "@/lib/models/AutomatedEventConfig";

import type { EventOption } from "@/lib/events/hosting";

export function NightlyPlannerPanel({ canManage }: { canManage: boolean }) {
  const [candidates, setCandidates] = useState<EventOption[]>([]);
  const [q, search] = useState(""),
    [filter, select] = useState("Selected"),
    [preview, setPreview] = useState<string[]>([]);
  const [config, setConfig] = useState<NightlyScheduleConfig | null>(null);

  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/events/nightly")
      .then((r) =>
        r.ok
          ? r.json()
          : Promise.reject(new Error("Could not load nightly schedule")),
      )
      .then((data) => {
        setConfig(data.nightly);
        setCandidates(data.choices);
      })
      .catch((error) => setMessage(error.message));
  }, []);

  function patch(p: Partial<NightlyScheduleConfig>) {
    setPreview([]);
    setMessage("");
    setConfig((current) => (current ? { ...current, ...p } : current));
  }

  /*
   * Each game and each of its editions is its own rotation entry, as in the
   * old pop-up planner — OpenRA's Red Alert, Tiberian Dawn and Dune 2000 can
   * all be eligible and alternate. Entries are keyed by slug + edition.
   */
  const sameEntry = (
    g: { slug: string; editionSlug?: string | null },
    slug: string,
    editionSlug: string | null,
  ) => g.slug === slug && (g.editionSlug || null) === editionSlug;

  function entryFor(slug: string, editionSlug: string | null) {
    return config?.games.find((g) => sameEntry(g, slug, editionSlug));
  }

  function toggle(slug: string, editionSlug: string | null, enabled: boolean) {
    if (!config) return;
    const candidate = candidates.find(
      (c) => c.slug === slug && c.editionSlug === editionSlug,
    );
    const existing = entryFor(slug, editionSlug);
    const games = existing
      ? config.games.map((g) => (g === existing ? { ...g, enabled } : g))
      : [
          ...config.games,
          {
            slug,
            enabled,
            editionSlug,
            hostingMode: candidate?.hosted
              ? ("hosted" as const)
              : ("event" as const),
            weight: 1,
            minimumDaysBetweenEvents: 0,
          },
        ];
    patch({ games });
  }

  async function save() {
    if (!config) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/events/nightly", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Could not save schedule");
      setMessage(
        "Nightly schedule saved. Existing events and RSVPs were not changed.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save schedule",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <details
      className="rounded-2xl border border-border bg-card p-5"
      aria-label="Nightly Game Nights"
    >
      <summary className="cursor-pointer font-bold">
        Manage Game Nights{" "}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          {config
            ? (config.enabled
                ? config.localTime + " " + config.timezone
                : "Scheduling off") +
              " · " +
              config.games.filter((g) => g.enabled).length +
              " selected"
            : message || "Loading…"}
        </span>
      </summary>
      <p className="mt-1 text-sm text-muted-foreground">
        Schedule one Game Night each evening. Only published multiplayer options
        are available. Existing events stay in place when this schedule changes.
      </p>
      {config && (
        <fieldset disabled={!canManage || saving} className="mt-4 space-y-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => patch({ enabled: e.target.checked })}
            />
            Enable nightly scheduling
          </label>
          <div className="flex flex-wrap gap-3">
            <label className="text-sm">
              Local time{" "}
              <input
                className="ml-2 rounded border bg-background px-2 py-1"
                type="time"
                value={config.localTime}
                onChange={(e) => patch({ localTime: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Time zone{" "}
              <datalist id="night-zones">
                {Intl.supportedValuesOf("timeZone").map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </datalist>
              <input
                list="night-zones"
                className="ml-2 rounded border bg-background px-2 py-1"
                value={config.timezone}
                onChange={(e) => patch({ timezone: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Duration (hours){" "}
              <input
                className="ml-2 w-20 rounded border bg-background px-2 py-1"
                type="number"
                min="0.5"
                max="24"
                step="0.5"
                value={config.durationHours}
                onChange={(e) =>
                  patch({ durationHours: Number(e.target.value) })
                }
              />
            </label>
          </div>
          <details>
            <summary className="cursor-pointer">
              Advanced timing and notifications
            </summary>
            <div className="my-3 flex flex-wrap gap-3 text-sm">
              <label className="text-sm">
                Warmup (hours){" "}
                <input
                  className="ml-2 w-20 rounded border bg-background px-2 py-1"
                  type="number"
                  min="1"
                  max="24"
                  value={config.warmupHours ?? 4}
                  onChange={(e) =>
                    patch({ warmupHours: Number(e.target.value) })
                  }
                />
              </label>
              <label className="text-sm">
                Grace (hours){" "}
                <input
                  className="ml-2 w-20 rounded border bg-background px-2 py-1"
                  type="number"
                  min="0"
                  max="24"
                  value={config.graceHours ?? 1}
                  onChange={(e) =>
                    patch({ graceHours: Number(e.target.value) })
                  }
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={config.weeklyNotification?.enabled ?? false}
                  onChange={(e) =>
                    patch({
                      weeklyNotification: {
                        ...(config.weeklyNotification || {
                          weekday: 1,
                          localTime: "10:00",
                        }),
                        enabled: e.target.checked,
                      },
                    })
                  }
                />
                Weekly in-app schedule notice
              </label>
              <label>
                Day{" "}
                <select
                  className="ml-1 rounded border bg-background px-2 py-1"
                  value={config.weeklyNotification?.weekday ?? 1}
                  onChange={(e) =>
                    patch({
                      weeklyNotification: {
                        ...(config.weeklyNotification || {
                          enabled: false,
                          localTime: "10:00",
                        }),
                        weekday: Number(e.target.value),
                      },
                    })
                  }
                >
                  {[
                    "Sunday",
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                  ].map((day, i) => (
                    <option value={i} key={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Time{" "}
                <input
                  className="ml-1 rounded border bg-background px-2 py-1"
                  type="time"
                  value={config.weeklyNotification?.localTime ?? "10:00"}
                  onChange={(e) =>
                    patch({
                      weeklyNotification: {
                        ...(config.weeklyNotification || {
                          enabled: false,
                          weekday: 1,
                        }),
                        localTime: e.target.value,
                      },
                    })
                  }
                />
              </label>
            </div>
          </details>
          <div className="flex flex-wrap items-center gap-3">
            <input
              aria-label="Search rotation"
              placeholder="Search games or editions"
              className="grow rounded-lg border border-border bg-background p-2"
              value={q}
              onChange={(e) => {
                search(e.target.value);
                select("All");
              }}
            />
            <select
              aria-label="Show options"
              className="rounded-lg border border-border bg-background p-2"
              value={filter}
              onChange={(e) => select(e.target.value)}
            >
              {[
                "Selected",
                "All",
                "Dedicated ready",
                "Other multiplayer",
                "Needs attention",
              ].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </div>
          <div className="max-h-96 divide-y divide-border overflow-auto rounded-lg border border-border">
            {config.games
              .filter(
                (g) =>
                  g.enabled &&
                  !candidates.some((c) => sameEntry(g, c.slug, c.editionSlug)),
              )
              .map((g) => (
                <label
                  key={g.slug + g.editionSlug}
                  className="block p-3 text-amber-500"
                >
                  <input
                    type="checkbox"
                    checked
                    onChange={() =>
                      toggle(g.slug, g.editionSlug || null, false)
                    }
                  />{" "}
                  {g.slug} {g.editionSlug} · No longer eligible
                </label>
              ))}
            {candidates
              .filter((c) => {
                const selected = entryFor(c.slug, c.editionSlug);
                return (
                  (c.title + " " + c.name)
                    .toLowerCase()
                    .includes(q.toLowerCase()) &&
                  (filter === "All" ||
                    (filter === "Selected" && selected?.enabled) ||
                    (filter === "Dedicated ready" && c.hosted) ||
                    (filter === "Other multiplayer" && !c.hosted) ||
                    (filter === "Needs attention" &&
                      selected?.enabled &&
                      selected.hostingMode === "hosted" &&
                      !c.hosted))
                );
              })
              .map((c) => {
                const g = entryFor(c.slug, c.editionSlug);
                const update = (values: Partial<NonNullable<typeof g>>) =>
                  patch({
                    games: config.games.map((i) =>
                      i === g ? { ...i, ...values } : i,
                    ),
                  });
                return (
                  <div
                    key={c.key}
                    className="flex flex-wrap items-center gap-3 p-3 text-sm"
                  >
                    <label className="grow">
                      <input
                        type="checkbox"
                        checked={!!g?.enabled}
                        onChange={(e) =>
                          toggle(c.slug, c.editionSlug, e.target.checked)
                        }
                      />{" "}
                      {c.title} {c.editionSlug && " / " + c.name}
                      <span className="block pl-5 text-xs text-muted-foreground">
                        {c.reason}
                      </span>
                    </label>
                    {g?.enabled && (
                      <>
                        <select
                          aria-label={"Hosting " + c.key}
                          className="rounded-md border border-border bg-background p-2"
                          value={g.hostingMode || ""}
                          onChange={(e) =>
                            update({
                              hostingMode: e.target.value as "hosted" | "event",
                            })
                          }
                        >
                          {!g.hostingMode && (
                            <option value="">Automatic (legacy)</option>
                          )}
                          <option value="hosted" disabled={!c.hosted}>
                            PlayBound hosted
                          </option>
                          <option value="event">Event only</option>
                        </select>
                        <details>
                          <summary className="cursor-pointer">Advanced</summary>
                          <label>
                            Weight{" "}
                            <input
                              className="w-16 bg-background"
                              type="number"
                              min={1}
                              max={100}
                              value={g.weight}
                              onChange={(e) =>
                                update({ weight: Number(e.target.value) })
                              }
                            />
                          </label>
                          <label>
                            Days between nights{" "}
                            <input
                              className="w-16 bg-background"
                              type="number"
                              min={0}
                              max={365}
                              value={g.minimumDaysBetweenEvents}
                              onChange={(e) =>
                                update({
                                  minimumDaysBetweenEvents: Number(
                                    e.target.value,
                                  ),
                                })
                              }
                            />
                          </label>
                        </details>
                      </>
                    )}
                  </div>
                );
              })}
          </div>
          <button
            type="button"
            className="mr-3 rounded-full border border-border px-4 py-2 text-sm"
            onClick={async () => {
              try {
                const res = await fetch("/api/admin/events/nightly", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(config),
                });
                const data = await res.json();
                setPreview(data.days || []);
                setMessage(
                  data.error || "Preview only. Existing nights stay scheduled.",
                );
              } catch {
                setMessage("Could not preview this schedule.");
              }
            }}
          >
            Preview 7 nights
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={save}
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            Save schedule
          </button>
        </fieldset>
      )}
      {preview.map((line) => (
        <p className="py-1 text-sm" key={line}>
          {line}
        </p>
      ))}
      {message && (
        <p className="mt-3 text-sm" role="status">
          {message}
        </p>
      )}
    </details>
  );
}
