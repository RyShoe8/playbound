"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useTelemetry } from "@/lib/telemetry";
import type { CompatibilityResult } from "@/lib/hardware/types";
import { checkDisplay } from "@/lib/hardware/display";
import { CheckCompatibilityCta } from "@/components/hardware/CheckCompatibilityCta";

const VERDICT_COLOR: Record<string, string> = {
  excellent: "text-play",
  good: "text-play",
  playable: "text-amber-500",
  limited: "text-orange-500",
  unsupported: "text-destructive",
  unknown: "text-muted-foreground",
};

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 40_000;

async function loadCompatibility(
  gameSlug: string,
  editionSlug?: string | null,
  modsKey?: string
) {
  const params = new URLSearchParams({ gameSlug });
  if (editionSlug) params.set("editionSlug", editionSlug);
  if (modsKey) params.set("modSlugs", modsKey);
  const res = await fetch(`/api/hardware/compatibility?${params.toString()}`, {
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  return {
    hasProfile: Boolean(data?.hasProfile),
    result: (data?.result ?? null) as CompatibilityResult | null,
  };
}

export function GameHardwareCompatibility({
  gameSlug,
  editionSlug,
  modSlugs,
}: {
  gameSlug: string;
  editionSlug?: string | null;
  modSlugs?: string[];
}) {
  const { status } = useSession();
  const { track } = useTelemetry();
  const [loading, setLoading] = useState(true);
  const [hasProfile, setHasProfile] = useState(false);
  const [result, setResult] = useState<CompatibilityResult | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncHint, setSyncHint] = useState<string | null>(null);

  const modsKey = (modSlugs || []).join(",");

  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;
    (async () => {
      try {
        const data = await loadCompatibility(gameSlug, editionSlug, modsKey);
        if (cancelled) return;
        setHasProfile(data.hasProfile);
        setResult(data.result);
        if (data.result) {
          track("game_compatibility_viewed", {
            gameSlug,
            verdict: data.result.verdict,
          });
        }
      } catch {
        if (!cancelled) setResult(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [gameSlug, editionSlug, modsKey, status, track]);

  useEffect(() => {
    if (!syncing) return;
    let cancelled = false;
    const started = Date.now();

    const tick = async () => {
      try {
        const data = await loadCompatibility(gameSlug, editionSlug, modsKey);
        if (cancelled) return;
        setHasProfile(data.hasProfile);
        setResult(data.result);
        if (data.hasProfile) {
          setSyncing(false);
          setSyncHint(null);
          if (data.result) {
            track("game_compatibility_viewed", {
              gameSlug,
              verdict: data.result.verdict,
            });
          }
          return;
        }
      } catch {
        /* keep polling */
      }
      if (cancelled) return;
      if (Date.now() - started >= POLL_TIMEOUT_MS) {
        setSyncing(false);
        setSyncHint(
          "Still no profile — open PlayBound while signed in, then try again."
        );
        return;
      }
      window.setTimeout(() => {
        void tick();
      }, POLL_INTERVAL_MS);
    };

    void tick();
    return () => {
      cancelled = true;
    };
  }, [syncing, gameSlug, editionSlug, modsKey, track]);

  if (loading) {
    return (
      <section className="rounded-xl border border-border bg-card p-4">
        <h3 className="font-semibold">Will this run on your PC?</h3>
        <p className="mt-2 text-sm text-muted-foreground">Checking…</p>
      </section>
    );
  }

  if (!hasProfile || !result) {
    return (
      <section className="rounded-xl border border-border bg-card p-4">
        <h3 className="font-semibold">Will this run on your PC?</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          {syncing
            ? "Waiting for hardware sync…"
            : "Open PlayBound while signed in to automatically check this game against your PC."}
        </p>
        <CheckCompatibilityCta
          gameSlug={gameSlug}
          surface="game_page"
          onLauncherOpened={() => {
            setSyncHint(null);
            setSyncing(true);
          }}
          statusHint={syncHint}
        />
      </section>
    );
  }

  return <HardwareComparison result={result} />;
}

export function HardwareComparison({result}: {result: CompatibilityResult}) {
  const {label, bars, notes, device} = checkDisplay(result);
  const color = VERDICT_COLOR[result.verdict];
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-4 [overflow-wrap:anywhere] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Will this run on your PC?</h3>
        <strong className={`text-sm ${color}`}>{label}</strong>
      </div>
      {device.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{device.join(" · ")}</p>}
      {notes.map(note => <p key={note} className="mt-2 text-sm">{note}</p>)}
      {bars.map(bar => (
        <div key={bar.key} className="mt-4 border-t border-border pt-3 text-sm tabular-nums">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span>{bar.label} <strong className="ml-1">{bar.have}</strong></span>
            <strong className={bar.state === "short" ? "text-orange-500" : bar.state === "minimum" ? "text-amber-500" : bar.state === "enough" ? "text-play" : "text-muted-foreground"}>{bar.status}</strong>
          </div>
          <div aria-hidden="true" className="relative my-2 h-2 overflow-hidden rounded-full bg-foreground/10">
            <div className={`h-full rounded-full ${bar.state === "short" ? "bg-orange-500" : bar.state === "minimum" ? "bg-amber-500" : "bg-play"}`} style={{width: bar.percent + "%"}} />
            {bar.mark != null && bar.mark < 100 && <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{left: bar.mark + "%"}}/>}
          </div>
          <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
            {bar.min && <span>Minimum {bar.min}</span>}
            {bar.rec && <span>Recommended {bar.rec}</span>}
          </div>
          {bar.action && <p className="mt-2 font-medium">{bar.action}</p>}
        </div>
      ))}
    </section>
  );
}
