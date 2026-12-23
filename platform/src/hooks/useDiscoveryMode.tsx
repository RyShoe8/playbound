"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { readProfileFilters, persistProfileFilter } from "./profileFilters";
import { useSession } from "next-auth/react";
import {
  DEFAULT_DISCOVERY_MODE,
  DISCOVERY_MODE_COOKIE,
  DISCOVERY_MODE_COOKIE_MAX_AGE,
  type DiscoveryMode,
} from "@/lib/access/discoveryMode";

const STORAGE_KEY = "pb_discovery";
const CHANGE_EVENT = "pb-discovery-mode-change";

export type DiscoveryModeContextValue = {
  mode: DiscoveryMode;
  setMode: (mode: DiscoveryMode) => void;
  ready: boolean;
};

const DiscoveryModeContext = createContext<DiscoveryModeContextValue | null>(null);

function isMode(value: string | null | undefined): value is DiscoveryMode {
  return value === "FREE" || value === "ALL";
}

function readLocalMode(): DiscoveryMode {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (isMode(v)) return v;
  } catch {
    /* private mode */
  }
  return DEFAULT_DISCOVERY_MODE;
}

function writeLocalMode(mode: DiscoveryMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
  try {
    document.cookie = `${DISCOVERY_MODE_COOKIE}=${mode};path=/;max-age=${DISCOVERY_MODE_COOKIE_MAX_AGE};samesite=lax`;
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribeLocal(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function DiscoveryModeProvider({ children }: { children: ReactNode }) {
  const { status, data:session } = useSession();
  const userId = session?.user?.id;
  const router = useRouter();
  const mode = useSyncExternalStore<DiscoveryMode>(
    subscribeLocal,
    readLocalMode,
    () => DEFAULT_DISCOVERY_MODE
  );
  const [ready, setReady] = useState(false);
  const syncedUser = useRef<string | null>(null);
  const localChoice = useRef(0);
  useEffect(() => {
    if (status === "loading") return;
    if (!userId || status !== "authenticated") syncedUser.current = null;
    let cancelled = false;
    const version = localChoice.current;
    void (async () => {
      if (userId && status === "authenticated" && syncedUser.current !== userId) {
        const prefs = await readProfileFilters(userId);
        if (cancelled) return;
        if (prefs) {
          syncedUser.current = userId;
          if (localChoice.current === version) {
            const saved = prefs.discoveryMode;
            if (saved === "PAID") writeLocalMode("ALL");
            else if (isMode(saved)) writeLocalMode(saved);
            else if (saved === undefined) await persistProfileFilter({discoveryMode:readLocalMode()});
          }
        }
      }
      if (!cancelled) setReady(true);
    })();
    return () => { cancelled = true; };
  }, [status, userId]);

  const setMode = useCallback(
    (next: DiscoveryMode) => {
      localChoice.current++;
      writeLocalMode(next);
      if (status === "authenticated") void persistProfileFilter({discoveryMode:next});
      router.refresh();
    },
    [status, router]
  );

  const value = useMemo<DiscoveryModeContextValue>(
    () => ({ mode, setMode, ready }),
    [mode, setMode, ready]
  );

  return <DiscoveryModeContext.Provider value={value}>{children}</DiscoveryModeContext.Provider>;
}

export function useDiscoveryMode(): DiscoveryModeContextValue {
  const ctx = useContext(DiscoveryModeContext);
  if (!ctx) {
    throw new Error("useDiscoveryMode must be used within DiscoveryModeProvider");
  }
  return ctx;
}
