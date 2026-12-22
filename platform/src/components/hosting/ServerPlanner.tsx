"use client";
import { telemetry } from "@/lib/telemetry";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { mountPlanner } from "@/lib/dedicatedHosting/plannerView";
import type { PlannerData } from "@/lib/dedicatedHosting/plannerData";
import "./hosting-planner.css";

export function ServerPlanner({
  data,
  slug,
  account,
  create,
  demo = false,
}: {
  data: PlannerData;
  slug?: string;
  account?: unknown;
  demo?: boolean;
  create?: (key: string, size: number) => void;
}) {
  const router = useRouter();
  const refresh = useRef<((account: unknown) => void) | undefined>(undefined);
  const action = useRef(create);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    refresh.current = mountPlanner(host, data, {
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
      plan: async (body?: unknown) => {
        const r = await fetch(
          "/api/hosting/plan",
          body
            ? {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
              }
            : { cache: "no-store" },
        );
        const json = await r.json();
        if (!r.ok) throw Error(json.error);
        return json;
      },
      create: (key: string, size: number) => action.current?.(key, size),
      slug,
      edition: new URLSearchParams(location.search).get("edition"),
      choose: ({
        tier,
        slots,
        region,
      }: {
        tier: string;
        slots: number;
        region: string;
      }) => {
        if (demo) {
          const order=host.parentElement?.querySelector<HTMLElement>("[data-sample-order]");
          if(order){
            order.textContent="Sample order for Arena "+tier+" · "+slots+" slots · "+region+". Checkout is disabled in this demo.";
            order.hidden=false;
            order.focus();
          }
          return;
        }
        router.push(
          "/hosting/" +
            tier +
            "?slots=" +
            slots +
            "&region=" +
            encodeURIComponent(region) +
            "#plans",
        );
      },
    });
    return () => host.replaceChildren();
  }, [data, slug, router, demo]);
  useEffect(() => {
    action.current = create;
  }, [create]);
  useEffect(() => {
    refresh.current?.(account);
  }, [account, data, slug]);
  return (
    <><div id="server-planner" ref={ref} className="pb-planner">
      <p>
        Compare Arena hosting, Forge for your own hardware and Orbit for your
        cloud account.
      </p>
    </div>
    {demo && <p tabIndex={-1} role="status" hidden data-sample-order className="rounded-lg border border-primary p-4"/>}</>
  );
}
