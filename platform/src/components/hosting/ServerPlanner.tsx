"use client";
import { telemetry } from "@/lib/telemetry";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { mountPlanner } from "@/lib/dedicatedHosting/plannerView";
import type { PlannerData } from "@/lib/dedicatedHosting/plannerData";
import { NAV_ICONS } from "@/components/shell/navIcons";
import { usePackage, type HostingOption } from "./PackageScope";
import "./hosting-planner.css";

type Refresh = ((account: unknown) => void) & { select: (option: string) => void };

/** Which tab a link asks for. Links to Arena's own sections open Arena. */
function optionFromHash(): HostingOption | undefined {
  const id = location.hash.slice(1);
  if (id === "arena" || id === "forge" || id === "orbit") return id;
  return ["packages", "plans", "games", "dedicated-games", "party-games", "locations"].includes(id) ? "arena" : undefined;
}

export function ServerPlanner({
  data,
  slug,
  account,
  create,
  demo = false,
  popular,
}: {
  data: PlannerData;
  slug?: string;
  account?: unknown;
  demo?: boolean;
  popular?: string[];
  create?: (key: string, size: number) => void;
}) {
  const router = useRouter();
  const refresh = useRef<Refresh | undefined>(undefined);
  const action = useRef(create);
  const { inPlace, setOption, choose } = usePackage();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    let shown: HostingOption | undefined;
    refresh.current = mountPlanner(host, data, {
      icons: NAV_ICONS,
      popular,
      option: inPlace ? optionFromHash() : undefined,
      openServers: () => router.push("/hosting/servers"),
      onOption: (option: HostingOption) => {
        setOption(option);
        // Keep the address shareable once someone picks a tab.
        if (inPlace && shown && shown !== option && optionFromHash() !== option) history.replaceState(null, "", "#" + option);
        shown = option;
      },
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
        if (inPlace) {
          choose({ tier, slots, region });
          const title = document.getElementById("packages");
          title?.scrollIntoView({ block: "start" });
          title?.focus({ preventScroll: true });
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
    }) as Refresh;
    const follow = () => {
      const option = inPlace && optionFromHash();
      if (option) refresh.current?.select(option);
    };
    window.addEventListener("hashchange", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
      host.replaceChildren();
    };
  }, [data, slug, router, demo, popular, inPlace, setOption, choose]);
  useEffect(() => {
    action.current = create;
  }, [create]);
  useEffect(() => {
    refresh.current?.(account);
  }, [account, data, slug]);
  return (
    <><div id="server-planner" ref={ref} className="pb-planner">
      <p>
        Rent a server with Arena, use your own machine with Forge, or your own
        cloud account with Orbit.
      </p>
    </div>
    {demo && <p tabIndex={-1} role="status" hidden data-sample-order className="rounded-lg border border-primary p-4"/>}</>
  );
}
