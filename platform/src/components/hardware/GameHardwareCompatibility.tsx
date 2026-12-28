"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useTelemetry } from "@/lib/telemetry";
import type { CompatibilityResult } from "@/lib/hardware/types";
import { pcCheckHtml, type PcListing } from "../../../public/library-owned/pcCheck.mjs";
import { checkDisplay } from "@/lib/hardware/display";
import { CheckCompatibilityCta } from "@/components/hardware/CheckCompatibilityCta";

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
  listing,
}: {
  listing: PcListing;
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

  const display = !loading && hasProfile && result ? checkDisplay(result) : undefined;
  return (
    <>
      {loading ? <p className="text-sm text-muted-foreground">Checking your PC…</p> : !display && (
        <>
          <p className="text-sm text-muted-foreground">
            {syncing ? "Waiting for hardware sync…" : "Open PlayBound while signed in to compare your PC with this game."}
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
        </>
      )}
      <div className="pc-check" dangerouslySetInnerHTML={{__html: pcCheckHtml(listing, display)}} />
    </>
  );
}
