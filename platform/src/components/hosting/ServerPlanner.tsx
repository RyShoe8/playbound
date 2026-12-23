"use client";
import { telemetry } from "@/lib/telemetry";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { mountPlanner } from "@/lib/dedicatedHosting/plannerView";
import type { PlannerData } from "@/lib/dedicatedHosting/plannerData";
import { NAV_ICONS } from "@/components/shell/navIcons";
import "./hosting-planner.css";

/** Checks another server against the plan someone already has. New plans are bought in HostingFlow. */
export function ServerPlanner({ data, account, create }: {
  data: PlannerData;
  account?: unknown;
  create?: (key: string, size: number) => void;
}) {
  const router = useRouter();
  const refresh = useRef<((account: unknown) => void) | undefined>(undefined);
  const action = useRef(create);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    refresh.current = mountPlanner(host, data, {
      icons: NAV_ICONS,
      openServers: () => router.push("/hosting/servers"),
      hosts: async () => {
        const res = await fetch("/api/hosting/self-hosted", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ op: "list" }),
        });
        if (!res.ok) throw Error();
        return res.json();
      },
      track: (event: string, props: Record<string, string>) =>
        void telemetry.track(event, props),
      create: (key: string, size: number) => action.current?.(key, size),
      choose: ({ tier, slots, region }: { tier: string; slots: number; region: string }) =>
        router.push("/hosting/" + tier + "?slots=" + slots + "&region=" + encodeURIComponent(region) + "#plans"),
    });
    return () => host.replaceChildren();
  }, [data, router]);
  useEffect(() => {
    action.current = create;
  }, [create]);
  useEffect(() => {
    refresh.current?.(account);
  }, [account, data]);
  return (
    <div id="server-planner" ref={ref} className="pb-planner">
      <p>
        Rent a server with Arena, use your own machine with Forge, or your own
        cloud account with Orbit.
      </p>
    </div>
  );
}
