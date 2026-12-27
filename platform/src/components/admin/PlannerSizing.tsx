"use client";
import { useState } from "react";
import type { Review } from "@/lib/dedicatedHosting/sizingReview";
import { MIN_SETTLED_SAMPLES, RESOURCE_WARMUP_MS } from "@/lib/communityHosting/resourceMeasurement";
type Data = {
  latest?: Review;
  current: boolean;
  version: string | null;
  baseline: number;
  canEdit: boolean;
  count: number;
  observed?: {
    cpuCores: number;
    ramBytes: number;
    measuredThroughPlayers: number;
  };
};
const labels = {
  cores: "CPU cores at peak",
  ram: "Peak RAM (GiB)",
  players: "Players tested",
  disk: "Disk incl. updates (GiB)",
  upload: "Upload (Mbps)",
  ports: "Ports per server",
};
const url = "/api/admin/hosting/sizing";
export function PlannerSizing({
  profiles,
}: {
  profiles: {
    key: string;
    title: string;
    editionName: string | null;
    startupTest?: { cpuCores: number; ramBytes: number; at: string } | null;
  }[];
}) {
  const [key, setKey] = useState(""),
    [os, setOS] = useState("ubuntu");
  const startup = profiles.find(profile => profile.key === key)?.startupTest;
  const [data, setData] = useState<Data | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function load(key: string, os: string, success = "") {
    setBusy(true);
    setData(null);
    setMessage("Loading…");
    if (!key) {
      setMessage("");
      setBusy(false);
      return;
    }
    try {
      const response = await fetch(
        url + "?" + new URLSearchParams({ key, os }),
        { cache: "no-store" },
      );
      if (!response.ok) throw Error();
      setData(await response.json());
      setMessage(success);
    } catch {
      setMessage(
        "No profile available. Run a dedicated server test and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-primary">
        Review hardware estimates
      </summary>
      <p className="my-2">
        Applies to every plan. Use measurements from one server, including
        startup. Reviews expire after 90 days or a version or baseline change.
        Scheduling and billing stay unchanged.
      </p>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Game or edition"
          className="max-w-full rounded bg-background p-2"
          disabled={busy}
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            void load(e.target.value, os);
          }}
        >
          <option value="">Choose a game or edition</option>
          {profiles.map((p) => (
            <option key={p.key} value={p.key}>
              {p.title} · {p.editionName || p.key.split(":")[1] || "Base"}
            </option>
          ))}
        </select>
        <select
          aria-label="Operating system"
          className="rounded bg-background p-2"
          disabled={busy}
          value={os}
          onChange={(e) => {
            setOS(e.target.value);
            void load(key, e.target.value);
          }}
        >
          <option value="ubuntu">Ubuntu</option>
          <option value="windows">Windows</option>
        </select>
      </div>
      <p role="status">{message}</p>
      {data && (
        <form
          key={data.latest?.revision ?? key}
          className="my-3 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const fields = new FormData(e.currentTarget);
            const reset =
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "value",
              ) === "reset";
            if (
              !String(fields.get("reason") || "").trim() ||
              (reset &&
                !window.confirm(
                  "Remove this sizing review and return to automatic estimates?",
                ))
            )
              return;
            setBusy(true);
            setMessage("Saving…");
            try {
              const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  key,
                  os,
                  revision: data.latest?.revision ?? null,
                  version: data.version,
                  baseline: data.baseline,
                  reason: fields.get("reason"),
                  metrics: reset
                    ? null
                    : Object.fromEntries(
                        Object.keys(labels).map((k) => [
                          k,
                          Number(fields.get(k)),
                        ]),
                      ),
                }),
              });
              if (response.status === 409)
                return await load(
                  key,
                  os,
                  "Profile changed. Review it again before saving.",
                );
              if (!response.ok) throw Error();
              await load(
                key,
                os,
                reset ? "Automatic estimates restored." : "Review saved.",
              );
            } catch {
              setMessage(
                "Couldn’t save. Check the values, reason and your admin permissions.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            {data.version || "Unknown version"} ·{" "}
            {data.count >= MIN_SETTLED_SAMPLES && data.observed ? (
              <>{data.count} settled readings · {data.observed.cpuCores} cores ·{" "}
                {Math.ceil(data.observed.ramBytes / 1048576)} MiB through{" "}
                {data.observed.measuredThroughPlayers} players.</>
            ) : (
              <>{data.count || 0}/{MIN_SETTLED_SAMPLES} settled readings. PlayBound measures running servers
                after {RESOURCE_WARMUP_MS / 60_000} minutes when the player count is available.</>
            )}
          </p>
          {startup && (
            <p className="text-muted-foreground">
              VPS startup only · {new Date(startup.at).toLocaleDateString()} ·{" "}
              {startup.cpuCores.toFixed(2)} cores · {Math.ceil(startup.ramBytes / 1048576)} MiB.
              This reading stays separate from the capacity estimate.
            </p>
          )}
          {data.latest && (
            <p>
              {data.current ? "Current" : "Inactive"} ·{" "}
              {data.latest.date.slice(0, 10)} · {data.latest.reason}
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            {Object.entries(labels).map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  readOnly={!data.canEdit}
                  className="block w-full rounded border border-border bg-background p-2"
                  name={k}
                  type="number"
                  required
                  min="0.001"
                  step={["players", "ports"].includes(k) ? 1 : "any"}
                  defaultValue={
                    data.latest?.metrics?.[k as keyof typeof labels]
                  }
                />
              </label>
            ))}
          </div>
          {data.canEdit && (
            <>
              <label className="block">
                Measurement source or reason
                <input
                  className="block w-full rounded border border-border bg-background p-2"
                  name="reason"
                  required
                  minLength={5}
                  maxLength={500}
                />
              </label>
              <button
                disabled={busy}
                className="rounded bg-primary px-3 py-2 text-primary-foreground"
              >
                Save review
              </button>
              {data.latest?.metrics && (
                <button
                  disabled={busy}
                  value="reset"
                  formNoValidate
                  className="ml-3 text-primary"
                >
                  Restore automatic estimates
                </button>
              )}
            </>
          )}
        </form>
      )}
    </details>
  );
}
