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
import { readProfileFilters, persistProfileFilter } from "./profileFilters";
import { useSession } from "next-auth/react";
import type {
  CompatibilityFilterMode,
  DeviceType,
} from "@/lib/compatibility/compatibility";
import { useDevice, type DeviceInfo } from "@/hooks/useDevice";

const STORAGE_KEY = "pb-compatibility-filter";
const MOBILE_STORAGE_KEY = "pb-compatibility-filter-mobile";
const COOKIE_KEY = "pb-compat-filter";
const CHANGE_EVENT = "pb-compatibility-filter-change";

export type CompatibilityFilterContextValue = {
  mode: CompatibilityFilterMode;
  setMode: (mode: CompatibilityFilterMode) => void;
  device: DeviceInfo;
  showCompatibleOnly: boolean;
  ready: boolean;
};

const CompatibilityFilterContext = createContext<CompatibilityFilterContextValue | null>(
  null
);

function isMode(value: string | null | undefined): value is CompatibilityFilterMode {
  return value === "compatible" || value === "all";
}

function isMobileViewport(): boolean {
  return window.matchMedia("(max-width: 767px)").matches;
}

function readLocalMode(): CompatibilityFilterMode {
  const mobile = isMobileViewport();
  try {
    const v = localStorage.getItem(mobile ? MOBILE_STORAGE_KEY : STORAGE_KEY);
    if (isMode(v)) return v;
  } catch {
    /* private mode */
  }
  // Keep phone and desktop choices independent. A saved desktop preference
  // must not hide the PC catalog the first time someone opens the site on a phone.
  return mobile ? "all" : "compatible";
}

function writeLocalMode(mode: CompatibilityFilterMode) {
  try {
    localStorage.setItem(isMobileViewport() ? MOBILE_STORAGE_KEY : STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
  try {
    document.cookie = `${COOKIE_KEY}=${mode};path=/;max-age=31536000;samesite=lax`;
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribeLocal(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  const mobileQuery = window.matchMedia("(max-width: 767px)");
  mobileQuery.addEventListener("change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
    mobileQuery.removeEventListener("change", onChange);
  };
}

export function CompatibilityProvider({
  children,
  ssrDevice = "desktop",
}: {
  children: ReactNode;
  ssrDevice?: DeviceType;
}) {
  const { status, data:session } = useSession();
  const userId = session?.user?.id;
  const device = useDevice(ssrDevice);
  const mode = useSyncExternalStore<CompatibilityFilterMode>(
    subscribeLocal,
    readLocalMode,
    () => "compatible"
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
      if (userId && status === "authenticated" && !device.isMobile && syncedUser.current !== userId) {
        const prefs = await readProfileFilters(userId);
        if (cancelled) return;
        if (prefs) {
          syncedUser.current = userId;
          if (localChoice.current === version) {
            const saved = prefs.compatibilityFilter;
            if (isMode(saved)) writeLocalMode(saved);
            else if (saved === undefined) await persistProfileFilter({compatibilityFilter:readLocalMode()});
          }
        }
      }
      if (!cancelled) setReady(true);
    })();
    return () => { cancelled = true; };
  }, [status, userId, device.isMobile]);

  /*
   * Mirror the mode onto <html> for the pre-hydration CSS.
   *
   * Phones default to all games, so first paint shows everything; globals.css
   * hides desktop-only games on mobile devices under 768px once a viewer has chosen
   * "This Device", which CSS cannot read from localStorage.
   */
  useEffect(() => {
    document.documentElement.classList.toggle("compat-only", mode === "compatible");
    document.documentElement.classList.toggle("mobile-device", device.isMobile || device.isTablet);
  }, [mode, device.isMobile, device.isTablet]);

  const setMode = useCallback(
    (next: CompatibilityFilterMode) => {
      localChoice.current++;
      writeLocalMode(next);
      if (status === "authenticated" && !device.isMobile) void persistProfileFilter({compatibilityFilter:next});
    },
    [status, device.isMobile]
  );

  const value = useMemo<CompatibilityFilterContextValue>(
    () => ({
      mode,
      setMode,
      device,
      showCompatibleOnly: mode === "compatible",
      ready,
    }),
    [mode, setMode, device, ready]
  );

  return (
    <CompatibilityFilterContext.Provider value={value}>
      {children}
    </CompatibilityFilterContext.Provider>
  );
}

export function useCompatibilityFilter(): CompatibilityFilterContextValue {
  const ctx = useContext(CompatibilityFilterContext);
  if (!ctx) {
    throw new Error("useCompatibilityFilter must be used within CompatibilityProvider");
  }
  return ctx;
}
