"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { mountMachines } from "@/lib/dedicatedHosting/machinePanel";
import "./hosting-planner.css";
export function ConnectedMachines() {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current!;
    const controller = new AbortController();
    const request = async (body: unknown) => {
      const res = await fetch("/api/hosting/self-hosted", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) throw Error("Machine unavailable");
      return res.json();
    };
    request({ op: "list" })
      .then((account) =>
        mountMachines(
          root,
          account,
          request,
          null,
          async (id: string) => {
            await request({ op: "disconnect", id });
            return true;
          },
          null,
          null,
          async (body: unknown) => {
            const res = await fetch("/api/parties", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            });
            const data = await res.json();
            if (!res.ok || !data.party?.id)
              throw Error(data.error || "Could not start the party.");
            router.push("/party/" + encodeURIComponent(data.party.id));
          },
        ),
      )
      .catch(() => {});
    return () => {
      controller.abort();
      root.replaceChildren();
    };
  }, [router]);
  return <div ref={ref} className="pb-planner pb-machines" />;
}
