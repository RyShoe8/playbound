"use client";

import { useRouter } from "next/navigation";
import { usePackage } from "./PackageScope";
import { useEffect, useState, useSyncExternalStore } from "react";

function subscribeToRegion(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}
type Package = { slots: number; priceCents: number };

export function BasicSlotPicker({
  packages,
  available,
  region: defaultLabel,
  regionKey: defaultKey,
  regions = [],
  tier = "basic",
}: {
  regions?: { key: string; label: string }[];
  tier?: string;
  packages: Package[];
  available: boolean;
  region: string;
  regionKey: string;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState("");
  const fromPlan = useSyncExternalStore(
    subscribeToRegion,
    () => new URLSearchParams(location.search).get("region") ?? "",
    () => "",
  );
  const { slots: selected, region: planned, select: setSelected } = usePackage();
  const selectedRegion = regions.find((r) => r.key === (picked || planned || fromPlan));
  const region = selectedRegion?.label || defaultLabel;
  const regionKey = selectedRegion?.key || defaultKey;

  useEffect(() => {
    const requested = Number(
      new URLSearchParams(window.location.search).get("slots"),
    );
    if (requested && packages.some((p) => p.slots === requested))
      setSelected(requested);
  }, [packages, setSelected]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen =
    packages.find((item) => item.slots === selected) ?? packages[0];
  const [stock, setStock] = useState<number[] | null>(null);
  useEffect(() => {
    if (!available || !regionKey) return;
    const c = new AbortController();
    const update = () =>
      fetch(
        "/api/hosting/availability?tier=" +
          tier +
          "&region=" +
          encodeURIComponent(regionKey),
        { signal: c.signal, cache: "no-store" },
      )
        .then((r) => r.json())
        .then((data) => {
          if (!c.signal.aborted)
            setStock(
              data.region === regionKey && Array.isArray(data.slots)
                ? data.slots
                : null,
            );
        })
        .catch(() => {
          if (!c.signal.aborted) setStock(null);
        });
    void update();
    const timer = setInterval(() => {
      if (!document.hidden) void update();
    }, 60000);
    return () => {
      clearInterval(timer);
      c.abort();
    };
  }, [available, tier, regionKey]);
  const full = !!chosen && !!stock && !stock.includes(chosen.slots);
  async function checkout() {
    if (!chosen || !available || !regionKey || busy) return;
    setBusy(true);
    setError(null);
    try {
      const storageKey = `playbound-${tier}-checkout:${regionKey}:${chosen.slots}:${chosen.priceCents}`;
      let checkoutKey = window.sessionStorage.getItem(storageKey);
      if (!checkoutKey) {
        checkoutKey = crypto.randomUUID().replaceAll("-", "");
        window.sessionStorage.setItem(storageKey, checkoutKey);
      }
      const res = await fetch("/api/hosting/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tier,
          regionKey,
          slots: chosen.slots,
          expectedPriceCents: chosen.priceCents,
          checkoutKey,
        }),
      });
      if (res.status === 401) {
        router.push(
          `/login?callbackUrl=${encodeURIComponent("/hosting/" + tier + "?slots=" + chosen.slots + "&region=" + encodeURIComponent(regionKey) + "#plans")}`,
        );
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const message =
          typeof data?.error === "string"
            ? data.error
            : "Could not start checkout";
        if (
          /hold has expired|session is no longer open|key already belongs/i.test(
            message,
          )
        ) {
          window.sessionStorage.removeItem(storageKey);
        }
        throw new Error(
          message === "SOLD_OUT"
            ? "No hosting capacity is available in this region right now. Please try again later."
            : message,
        );
      }
      if (
        typeof data?.url !== "string" ||
        new URL(data.url).hostname !== "checkout.stripe.com"
      ) {
        throw new Error("Checkout returned an invalid destination");
      }
      window.location.assign(data.url);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not start checkout",
      );
      setBusy(false);
    }
  }
  return (
    <div className="rounded-xl border border-border bg-background/60 p-4">
      {regions.length > 1 && (
        <label className="mb-4 block text-sm font-semibold">
          Server location
          <select
            value={regionKey}
            disabled={busy}
            className="mt-2 w-full rounded-lg border border-border bg-background p-3"
            onChange={(e) => {
              setPicked(e.target.value);
              setStock(null);
              setError(null);
            }}
          >
            {regions.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label htmlFor="basic-slots" className="text-sm font-semibold">
        Slots and monthly price
      </label>
      <p className="mt-1 text-xs text-muted-foreground">
        One pool for every game you host. {region} · no setup fee.
      </p>
      {packages.length ? (
        <select
          id="basic-slots"
          value={chosen?.slots ?? 0}
          onChange={(event) => {
            setSelected(Number(event.target.value));
            setError(null);
          }}
          className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-3 text-sm font-semibold text-foreground"
        >
          {packages.map((item) => (
            <option key={item.slots} value={item.slots}>
              {item.slots} slots · {Math.ceil(item.slots / 8)}{" "}
              {item.slots <= 8 ? "server" : "servers"}
              {stock && !stock.includes(item.slots) ? " (full)" : ""} — $
              {(item.priceCents / 100).toFixed(2)}/month
            </option>
          ))}
        </select>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          Packages will be announced soon.
        </p>
      )}
      {chosen ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {chosen.slots} slots · {Math.ceil(chosen.slots / 8)} running{" "}
          {chosen.slots <= 8 ? "server" : "servers"} at a time. Save up to 10
          configurations. Stopped servers free their slots.
        </p>
      ) : null}
      {chosen && (
        <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold text-primary">
          <a href="#dedicated-games" onClick={() => setSelected(chosen.slots)}>
            See games and editions for {chosen.slots} slots ↓
          </a>
          <a href="#party-games">Party games ↓</a>
        </div>
      )}
      {available && chosen ? (
        <button
          type="button"
          disabled={busy || full}
          onClick={() => void checkout()}
          className="mt-4 w-full rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {full
            ? "Currently full in " + region
            : busy
              ? "Opening checkout…"
              : `Choose ${chosen.slots} slots`}
        </button>
      ) : (
        <p className="mt-4 rounded-lg bg-secondary px-3 py-2 text-center text-sm font-medium text-muted-foreground">
          Early access — coming soon
        </p>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-500">
          {error}
        </p>
      ) : null}
    </div>
  );
}
