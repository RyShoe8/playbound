"use client";

import { getImageProps } from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { MultiPassBadge } from "@/components/MultiPassBadge";
import { NAV_ICONS } from "@/components/shell/navIcons";
import type { PlannerData } from "@/lib/dedicatedHosting/plannerData";
import { mountPlanner } from "@/lib/dedicatedHosting/plannerView";
import { mountServers, mountShared, mountSupport } from "@/lib/dedicatedHosting/serversPage";
import { canOptimizeImage } from "@/lib/imageHosts";
import { telemetry } from "@/lib/telemetry";
import { PanelDemo, type PanelDemoHandle } from "./PanelTour";
import { panelIcon } from "./panelIcons";
import "./hosting-planner.css";
import "./servers-page.css";

async function request(path: string, method = "GET", body?: unknown) {
  const res = await fetch(path, { method, cache: "no-store", headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const openDiscord = () => void window.open("/api/hosting/support/discord", "_blank", "noopener,noreferrer");
const image = (src: string) => getImageProps({ src, alt: "", width: 64, height: 84, unoptimized: !canOptimizeImage(src) }).props.src;
function badge(name: string) {
  const node = document.createElement("span");
  createRoot(node).render(<MultiPassBadge name={name} />);
  return node;
}

/** My Servers for someone with a plan. The page itself is shared with the launcher: serversPage.js. */
export function HostingDashboard({ planner }: { planner?: PlannerData }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const demo = useRef<PanelDemoHandle>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const covers = useMemo(() => Object.fromEntries((planner?.games || []).filter((g) => g.cover).map((g) => [g.slug, image(g.cover!)])), [planner]);
  useEffect(() => {
    let page: { destroy: () => void } | null = null;
    let gone = false;
    void request("/api/hosting/me").then((me) => {
      if (gone) return;
      if (!me.subscription) throw new Error("No plan");
      page = mountServers(ref.current!, me, {
        request, covers, badge, openDiscord,
        icon: panelIcon,
        openServer: (id: string) => router.push("/hosting/servers/" + id),
        openParty: (id: string) => router.push("/party/" + id),
        openGame: (slug: string) => router.push("/games/" + slug),
        openParties: () => router.push("/hosting#party-games"),
        comparePlans: () => router.push("/hosting"),
        createParty: async (body: unknown) => (await request("/api/parties", "POST", body)).party,
        tryPanel: () => demo.current?.open(),
        ...(planner?.online ? {
          mountPlanner: (node: HTMLElement, account: unknown, create: (key: string, size: number) => void) => {
            const refresh = mountPlanner(node, planner, {
              icons: NAV_ICONS,
              openServers: () => router.push("/hosting/servers"),
              hosts: () => request("/api/hosting/self-hosted", "POST", { op: "list" }),
              track: (event: string, props: Record<string, string>) => void telemetry.track(event, props),
              create,
              choose: ({ tier, slots, region }: { tier: string; slots: number; region: string }) =>
                router.push("/hosting/" + tier + "?slots=" + slots + "&region=" + encodeURIComponent(region) + "#plans"),
            });
            refresh?.(account);
            return refresh;
          },
        } : {}),
      });
      setState("ready");
    }).catch(() => { if (!gone) setState("failed"); });
    return () => { gone = true; page?.destroy(); };
  }, [planner, covers, router, attempt]);
  return (
    <>
      {state === "loading" && <p role="status" className="text-muted-foreground">Loading your servers…</p>}
      {state === "failed" && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-5">
          Your servers didn’t load.
          <button type="button" className="rounded-lg border border-border px-4 py-2 font-semibold" onClick={() => { setState("loading"); setAttempt((n) => n + 1); }}>Try again</button>
        </p>
      )}
      <div ref={ref} />
      <PanelDemo ref={demo} />
    </>
  );
}

/** Servers shared with someone who has no plan, and their support requests. */
export function ServersWithoutPlan() {
  const router = useRouter();
  const shared = useRef<HTMLDivElement>(null);
  const support = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let gone = false;
    const known: Array<{ id: string; name: string }> = [];
    mountSupport(support.current!, () => known, { request, openDiscord });
    void request("/api/hosting/me").then((me) => {
      if (gone || !me.shared?.length) return;
      known.push(...me.shared);
      mountShared(shared.current!, me.shared, { openServer: (id: string) => router.push("/hosting/servers/" + id) });
    }).catch(() => { /* The plans above still work. */ });
    return () => { gone = true; };
  }, [router]);
  return <><div ref={shared} /><div ref={support} className="sv" /></>;
}
