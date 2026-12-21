"use client";
import { useSession } from "next-auth/react";
import { useEffect, useState, type ReactNode } from "react";
import {
  canShowParty,
  type PartyGame,
  type Rights,
} from "@/lib/multiPass/partyAccess";
import type { GameTier } from "@/lib/access/tierMap";
let lastInvalidation: Event | undefined;
let cached: { key: string; at: number; data: Promise<Rights> } | undefined;
function rights(key: string) {
  if (!cached || cached.key !== key || Date.now() - cached.at > 30000) {
    cached = {
      key,
      at: Date.now(),
      data: fetch("/api/me/entitlements", { cache: "no-store" }).then(
        async (r) => {
          if (!r.ok) throw Error();
          return r.json();
        },
      ),
    };
  }
  return cached.data;
}

export function PartyAccess({
  game,
  tier,
  standalone = false,
  children,
}: {
  game: PartyGame;
  tier: GameTier;
  standalone?: boolean;
  children: ReactNode;
}) {
  if (canShowParty(game, tier, standalone)) return children;
  return (
    <Owned game={game} tier={tier}>
      {children}
    </Owned>
  );
}
function Owned({
  game,
  tier,
  children,
}: {
  game: PartyGame;
  tier: GameTier;
  children: ReactNode;
}) {
  const { data } = useSession();
  const key = data?.user?.id;
  const [result, setResult] = useState<{ key: string; value: Rights } | null>(
    null,
  );
  useEffect(() => {
    if (!key) return;
    let alive = true;
    let version = 0;
    const check = () => {
      const request = ++version;
      void rights(key)
        .then((value) => {
          if (alive && request === version) setResult({ key, value });
        })
        .catch(() => {
          if (alive && request === version) setResult(null);
        });
    };
    const refresh = (event: Event) => {
      if (lastInvalidation !== event) {
        cached = undefined;
        lastInvalidation = event;
      }
      check();
    };
    check();
    window.addEventListener("multi-pass-changed", refresh);
    window.addEventListener("focus", check);
    return () => {
      alive = false;
      window.removeEventListener("multi-pass-changed", refresh);
      window.removeEventListener("focus", check);
    };
  }, [key]);
  if (!key || result?.key !== key) return null;
  return canShowParty(game, tier, false, result.value) ? children : null;
}
