"use client";

import { getImageProps } from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NAV_ICONS } from "@/components/shell/navIcons";
import { mountHostingFlow } from "@/lib/dedicatedHosting/hostingFlow";
import { planQuery, readPlan } from "@/lib/dedicatedHosting/hostingPlan";
import type { PlannerData } from "@/lib/dedicatedHosting/plannerData";
import { canOptimizeImage } from "@/lib/imageHosts";
import { telemetry } from "@/lib/telemetry";
import { PanelDemo, type PanelDemoHandle } from "./PanelTour";
import { CONTIGUOUS_US_STATE_PATHS } from "./usStates";
import "./hosting-planner.css";
import "./hosting-flow.css";

export type HostingPlace = { key: string; label: string; lat: number | null; lon: number | null; point: { x: number; y: number } | null };
type PartyGame = { slug: string; title: string; cover?: string; origin?: string };
type Order = { tier: string; slots: number; price: number; region: string; keys: string[] };

const OPTIONS = ["arena", "forge", "orbit"];
const STEPS = ["games", "place", "plan", "system"];
const startStep = (option: string) => option === "forge" ? "place" : option === "orbit" ? "system" : "games";

/** The address keeps the open tab and screen, so Back and shared links work. */
function readHash() {
  const [option, step = startStep(option)] = location.hash.slice(1).split("-");
  return OPTIONS.includes(option) && STEPS.includes(step) && (step !== "system" || option === "orbit") ? { option, step } : null;
}
const writeHash = (option: string, step: string) => "#" + option + (step === startStep(option) ? "" : "-" + step);

const image = (src: string) =>
  getImageProps({ src, alt: "", width: 256, height: 342, unoptimized: !canOptimizeImage(src) }).props.src;

async function startCheckout({ tier, slots, price, region }: Order) {
  const storageKey = `playbound-${tier}-checkout:${region}:${slots}:${price}`;
  let checkoutKey = sessionStorage.getItem(storageKey);
  if (!checkoutKey) {
    checkoutKey = crypto.randomUUID().replaceAll("-", "");
    sessionStorage.setItem(storageKey, checkoutKey);
  }
  const res = await fetch("/api/hosting/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tier, regionKey: region, slots, expectedPriceCents: price, checkoutKey }),
  });
  if (res.status === 401) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = typeof data?.error === "string" ? data.error : "Could not start checkout. Please try again.";
    if (/hold has expired|session is no longer open|key already belongs/i.test(message)) sessionStorage.removeItem(storageKey);
    throw new Error(message === "SOLD_OUT" ? "This size is full right now. Try another size, or check back soon." : message);
  }
  if (typeof data?.url !== "string" || new URL(data.url).origin !== "https://checkout.stripe.com") throw new Error("Checkout returned an invalid destination");
  return data.url as string;
}

export function HostingFlow({
  data,
  places,
  partyGames,
  boost,
  popular,
  slug,
  demo = false,
}: {
  data: PlannerData;
  places: HostingPlace[];
  partyGames: PartyGame[];
  boost: { enabled: boolean; seats: number };
  popular?: string[];
  /** Start with this game picked. */
  slug?: string;
  /** Sample data: nothing can be bought. */
  demo?: boolean;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const panel = useRef<PanelDemoHandle>(null);
  const [returned, setReturned] = useState("");
  useEffect(() => {
    const host = ref.current!;
    const query = new URLSearchParams(location.search);
    const linked = readPlan(data, location.search);
    const edition = query.get("edition");
    const ours = slug ? data.games.filter((g) => g.slug === slug) : [];
    const first = ours.find((g) => g.edition === edition) || ours.find((g) => data.plans.some((p) => p.sizes[g.key])) || ours[0];
    const checkout = query.get("checkout");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
    if (checkout) setReturned(checkout);
    const flow = mountHostingFlow(host, data, {
      icons: NAV_ICONS,
      compact: !slug,
      statePaths: CONTIGUOUS_US_STATE_PATHS,
      popular,
      places,
      partyGames,
      boost,
      image,
      start: {
        ...linked,
        ...(first && !linked.keys.length ? { keys: [first.key] } : {}),
        ...(checkout === "canceled" ? { option: "arena", step: "plan" } : readHash()),
        party: location.hash === "#party-games",
      },
      locate: async () => {
        const res = await fetch("/api/geo/me", { cache: "no-store" });
        return res.ok ? res.json() : null;
      },
      stock: async (tier: string, region: string) => {
        const res = await fetch(`/api/hosting/availability?tier=${tier}&region=${encodeURIComponent(region)}`, { cache: "no-store" });
        const found = await res.json();
        return found.region === region ? found.slots : null;
      },
      checkout: async (order: Order) => {
        if (demo) throw new Error("This is sample data, so checkout is off.");
        const url = await startCheckout(order);
        if (url) location.assign(url);
        else router.push("/login?callbackUrl=" + encodeURIComponent("/hosting?" + planQuery(order) + "#arena-plan"));
      },
      hosts: async () => {
        const res = await fetch("/api/hosting/self-hosted", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "list" }) });
        if (!res.ok) throw Error();
        return res.json();
      },
      openServers: (product: string, choice: { machines: number; period: string }) => {
        if (demo) return;
        const params = new URLSearchParams({ product, machines: String(choice.machines), period: choice.period });
        router.push("/hosting/servers?" + params + "#software-license");
      },
      tryPanel: () => panel.current?.open(),
      track: (event: string, props: Record<string, string>) => void telemetry.track(event, props),
      onChange: ({ option, step, quiet }: { option: string; step: string; quiet: boolean }) => {
        const hash = writeHash(option, step);
        if (!quiet && location.hash !== hash) history.pushState(null, "", hash);
      },
    });
    const follow = () => {
      if (location.hash === "#panel-tour") return;
      const at = readHash() || { option: "arena", step: "games" };
      if (at.option !== flow.state.option || at.step !== flow.state.step) flow.open(at.option, at.step, true);
    };
    window.addEventListener("popstate", follow);
    window.addEventListener("hashchange", follow);
    return () => {
      window.removeEventListener("popstate", follow);
      window.removeEventListener("hashchange", follow);
      host.replaceChildren();
    };
  }, [data, places, partyGames, boost, popular, slug, demo, router]);
  return (
    <>
      {returned === "returned" && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/50 bg-primary/10 p-5">
          <span><strong>Thanks for your order.</strong> Your plan shows up in My Servers as soon as the payment is confirmed.</span>
          <Link href="/hosting/servers" className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground">Open My Servers</Link>
        </p>
      )}
      {returned === "canceled" && <p role="status" className="rounded-2xl border border-border bg-card p-5">Checkout was canceled and nothing was charged. Your plan is still here.</p>}
      <div id="server-planner" ref={ref}>
        <p>Rent always-on dedicated servers with Arena, use your own machine with Forge, or your own cloud account with Orbit.</p>
      </div>
      <PanelDemo ref={panel} />
    </>
  );
}
