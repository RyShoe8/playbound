"use client";
import { useEffect, useRef } from "react";
import { mountSoftwareBilling } from "@/lib/dedicatedHosting/plannerView";
import "./hosting-planner.css";

export function SoftwareBilling() {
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
    );
    return () => {
      controller.abort();
      root.replaceChildren();
    };
  }, []);
  return <div className="pb-planner pb-machines" ref={host} />;
}
