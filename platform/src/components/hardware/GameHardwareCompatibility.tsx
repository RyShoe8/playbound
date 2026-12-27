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
        <h3 className="font-semibold">Will This Game Run</h3>
        <p className="mt-2 text-sm text-muted-foreground">Checking…</p>
      </section>
    );
  }

  if (!hasProfile || !result) {
    return (
      <section className="rounded-xl border border-border bg-card p-4">
        <h3 className="font-semibold">Will This Game Run</h3>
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
  const {label, bars, notes, device, rating} = checkDisplay(result);
  const color = rating.level ? VERDICT_COLOR[result.verdict] : "text-muted-foreground";
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-4 [overflow-wrap:anywhere] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Will This Game Run</h3>
        <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      </div>
      <div className="mt-3 rounded-xl bg-secondary/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className={`text-xl font-black tracking-tight ${color}`}>{rating.name}</strong>
          {rating.level > 0 && <span className={`font-mono text-sm font-bold ${color}`}>{rating.level} / {rating.scale.length}</span>}
        </div>
        {rating.level > 0 && <div className={`my-2.5 flex -skew-x-12 gap-1 ${color}`} aria-hidden="true">
          {rating.scale.map((r,i)=><span key={r.name} className={`h-2 flex-1 rounded-[2px] ${i<rating.level?"bg-current":"bg-foreground/10"}`}/>)}
        </div>}
        <p className="mt-2 text-sm">{rating.line}</p>
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">How we rate your PC</summary>
          <ol className="mt-2 divide-y divide-border">
            {rating.scale.map((step,i)=><li key={step.name} aria-current={i+1===rating.level?"step":undefined}
              className={`flex flex-wrap gap-x-3 py-2 ${i+1===rating.level?color:"text-muted-foreground"}`}>
              <strong className="min-w-44">{i+1} · {step.name}</strong><span className="flex-[1_1_14rem]">{step.meaning}</span>
            </li>)}
          </ol>
          <p className="text-xs text-muted-foreground">Estimated from hardware requirements. Game settings, drivers and mods can change performance.</p>
        </details>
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
            {[...new Set([bar.mark,bar.targetMark])].map(m=>m!=null&&m<100?<span key={m} className="absolute inset-y-0 w-0.5 bg-foreground" style={{left:m+"%"}}/>:null)}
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
