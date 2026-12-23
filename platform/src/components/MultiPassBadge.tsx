"use client";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { useEffect, useState } from "react";
import { NavIcon } from "./shell/NavIcon";
import type { SubscriberProduct } from "@/lib/multiPass/subscriberBadges";

type Entry = { name: string; products: SubscriberProduct[] };
const labels = { arena: "Arena", forge: "Forge", orbit: "Orbit" };

const listeners = new Map<string, Set<(value: SubscriberProduct[]) => void>>();
const pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let interval: ReturnType<typeof setInterval> | undefined;
function queue(key: string) {
  pending.add(key);
  if (timer) return;
  timer = setTimeout(async () => {
    timer = undefined;
    const names = [...pending].filter((n) => listeners.has(n));
    pending.clear();
    for (let i = 0; i < names.length; i += 100) {
      const batch = names.slice(i, i + 100);
      try {
        const res = await fetch("/api/multi-pass/badges", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ names: batch }),
        });
        const entries: Entry[] = res.ok ? (await res.json()).badges ?? [] : [];
        const active = new Map(entries.map(row => [row.name, row.products]));
        batch.forEach((n) =>
          listeners.get(n)?.forEach((fn) => fn(active.get(n) ?? [])),
        );
      } catch {
        batch.forEach((n) => listeners.get(n)?.forEach((fn) => fn([])));
      }
    }
  }, 35);
}
function refresh() {
  listeners.forEach((_, n) => queue(n));
}
export function MultiPassMark({ size = 20 }: { size?: number }) {
  return (
    <span
      role="img"
      aria-label="Multi Pass"
      title="Multi Pass"
      style={{
        display: "inline-block",
        width: size,
        height: size,
        flexShrink: 0,
        verticalAlign: "middle",
        background: "url(/multi-pass.svg) center / contain no-repeat",
      }}
    />
  );
}
export function MultiPassBadge({ name }: { name?: string | null }) {
  const key = multiPassPublic ? name?.trim().toLowerCase() || "" : "";
  const [active, setActive] = useState<Entry | null>(null);
  useEffect(() => {
    if (!key) return;
    const update = (products: SubscriberProduct[]) => setActive({ name: key, products });
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(update);
    queue(key);
    if (!interval) {
      interval = setInterval(refresh, 120000);
      window.addEventListener("focus", refresh);
      window.addEventListener("multi-pass-changed", refresh);
    }
    return () => {
      const group = listeners.get(key);
      group?.delete(update);
      if (!group?.size) listeners.delete(key);
      if (!listeners.size) {
        clearInterval(interval);
        interval = undefined;
        window.removeEventListener("focus", refresh);
        window.removeEventListener("multi-pass-changed", refresh);
      }
    };
  }, [key]);
  return active?.name === key ? <SubscriberIcons products={active.products} /> : null;
}

export function SubscriberIcons({ products }: { products: SubscriberProduct[] }) {
  if (!products.length) return null;
  return (
    <span style={{ display: "inline-flex", gap: 3, marginInlineStart: 5, verticalAlign: "middle", alignItems: "center" }}>
      {products.map(product => product === "multiPass" ? <MultiPassMark key={product} size={18} /> : (
        <span key={product} role="img" aria-label={labels[product]} title={labels[product]}>
          <NavIcon name={product} size={18} className="block" />
        </span>
      ))}
    </span>
  );
}
