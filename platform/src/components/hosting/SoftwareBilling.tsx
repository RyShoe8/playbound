"use client";
import { useEffect, useRef } from "react";
import { mountSoftwareBilling } from "@/lib/dedicatedHosting/plannerView";
import "./hosting-planner.css";

export function SoftwareBilling({ machines = 1, period = "year", product }: { machines?: number; period?: string; product?: "forge" | "orbit" }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = host.current!;
    const controller = new AbortController();
    mountSoftwareBilling(
      root,
      async (body: unknown) => {
        const res = await fetch("/api/hosting/software", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!res.ok) throw Error("Billing unavailable");
        return res.json();
      },
      (url: string) => window.location.assign(url),
      { machines, period, product },
    );
    return () => {
      controller.abort();
      root.replaceChildren();
    };
  }, [machines, period, product]);
  return <div id="software-license" className="pb-planner pb-machines scroll-mt-24" ref={host} />;
}
