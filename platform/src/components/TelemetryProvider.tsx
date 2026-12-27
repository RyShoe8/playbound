"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { telemetry } from "@/lib/telemetry";
import {
  AHREFS_KEY,
  GA_MEASUREMENT_ID,
  isTelemetryExcludedPath,
} from "@/lib/telemetry/types";
import { createGa4Provider } from "@/lib/telemetry/providers/ga4";
import { createMongoProvider } from "@/lib/telemetry/providers/mongodb";
import { createConsoleProvider } from "@/lib/telemetry/providers/console";
import { setTelemetryUserId } from "@/lib/telemetry/context";
import { createAhrefsPageViewTracker } from "@/lib/telemetry/ahrefsPageViews";

declare global {
  interface Window {
    AhrefsAnalytics?: { sendEvent: (event: string) => void };
  }
}

const COOKIE_SCRIPT_SRC = "https://cdn.cookie-script.com/s/cd597c788ebcfd74bbccb96157b11d6b.js";
const trackAhrefsPage = createAhrefsPageViewTracker();

function AhrefsPageViewTracker({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  useEffect(() => {
    if (!enabled || !pathname) return;
    const send = () => {
      // SDK reads window.location itself: never send a view for a stale render.
      const query = searchParams?.toString();
      if (window.location.pathname !== pathname || new URLSearchParams(window.location.search).toString() !== (query || "")) return;
      trackAhrefsPage({
        pathname,
        search: query ? `?${query}` : "",
        notFound: Boolean(document.querySelector('meta[name="playbound-not-found"]')),
        send: window.AhrefsAnalytics ? () => window.AhrefsAnalytics!.sendEvent("pageview") : undefined,
      });
    };
    document.addEventListener("AhrefsAnalytics-ready", send);
    send();
    return () => document.removeEventListener("AhrefsAnalytics-ready", send);
  }, [enabled, pathname, searchParams]);
  return null;
}

/**
 * Loads GA4 + Ahrefs scripts, registers providers, auto page + identify.
 *
 * `gaEnabled` is decided on the server (VERCEL_ENV) so preview traffic never
 * reaches the production GA4 property. Console + Mongo still run in all envs
 * when this component is mounted.
 */
function registerProvidersOnce() {
  const providers = [createMongoProvider(), createGa4Provider()];
  if (process.env.NODE_ENV === "development") {
    providers.unshift(createConsoleProvider());
  }
  telemetry.use(providers);
}

let providersRegistered = false;

function ensureProviders() {
  if (providersRegistered) return;
  registerProvidersOnce();
  providersRegistered = true;
}

/**
 * Fires page views on App Router soft navigations.
 *
 * REQUIRED GA4 SETTING — otherwise every navigation is counted twice:
 *   Admin → Data Streams → Enhanced Measurement → Page views → advanced
 *   → UNCHECK "Page changes based on browser history events"
 */
function PageViewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastSent = useRef<string | null>(null);

  useEffect(() => {
    ensureProviders();
    if (!pathname || isTelemetryExcludedPath(pathname)) return;

    const query = searchParams?.toString();
    const path = query ? `${pathname}?${query}` : pathname;

    if (lastSent.current === path) return;
    lastSent.current = path;

    // Idle so page_view POSTs don't contend with App Router RSC on soft nav.
    const send = () => {
      // not-found pages set this meta; don't count 404s as content views.
      if (
        typeof document !== "undefined" &&
        document.querySelector('meta[name="playbound-not-found"]')
      ) {
        return;
      }
      const isWebdriver = typeof navigator !== "undefined" && Boolean(navigator.webdriver);
      void telemetry.page(path, {
        path,
        title: typeof document !== "undefined" ? document.title : undefined,
        ...(isWebdriver ? { webdriver: true } : {}),
      });
    };
    let idleId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(send, { timeout: 2000 });
    } else {
      timeoutId = setTimeout(send, 200);
    }
    return () => {
      if (idleId != null && typeof window !== "undefined" && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [pathname, searchParams]);

  return null;
}

function IdentifyFromSession() {
  const { data: session } = useSession();
  const lastId = useRef<string | null>(null);

  useEffect(() => {
    ensureProviders();
    const id = session?.user?.id ?? null;
    if (!id) {
      setTelemetryUserId(null);
      lastId.current = null;
      return;
    }
    if (lastId.current === id) return;
    lastId.current = id;
    void telemetry.identify(id, {
      username: session?.user?.username ?? null,
      role: session?.user?.role ?? null,
    });
  }, [session?.user?.id, session?.user?.username, session?.user?.role]);

  return null;
}

function TelemetryScripts({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();

  if (!enabled) return null;
  if (pathname && isTelemetryExcludedPath(pathname)) return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script id="ga4-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}', { send_page_view: false });
        `}
      </Script>
      <Script
        src="https://analytics.ahrefs.com/analytics.js"
        data-key={AHREFS_KEY}
        data-no-pageview-auto="true"
        strategy="afterInteractive"
      />
    </>
  );
}

export function TelemetryProvider({
  children,
  gaEnabled,
}: {
  children?: React.ReactNode;
  /** Load GA4 + Ahrefs (production only). */
  gaEnabled: boolean;
}) {
  // A slow consent CDN must not block hydration, the account session or filters.
  // Keep the CMP ahead of analytics. If it fails, never load external tags.
  const [cmp, setCmp] = useState<"pending" | "loaded" | "failed">("pending");
  const external = gaEnabled && cmp === "loaded";
  useEffect(() => {
    ensureProviders();
  }, []);

  return (
    <>
      {/*
        Each of these reads the pathname or the session while rendering, which
        Cache Components counts as uncached data. PageViewTracker was already
        boundaried for useSearchParams; the other two need it for the same
        reason. All three render nothing, so the fallback is null and the
        static shell is unaffected.
      */}
      {gaEnabled && <Script src={COOKIE_SCRIPT_SRC} strategy="afterInteractive" charSet="UTF-8"
        onReady={() => setCmp("loaded")} onError={() => setCmp("failed")} />}
      {(!gaEnabled || cmp !== "pending") && <>
        <Suspense fallback={null}>
          <TelemetryScripts enabled={external} />
        </Suspense>
        <Suspense fallback={null}>
          <PageViewTracker />
          <AhrefsPageViewTracker enabled={external} />
        </Suspense>
        <Suspense fallback={null}>
          <IdentifyFromSession />
        </Suspense>
      </>}
      {children}
    </>
  );
}
