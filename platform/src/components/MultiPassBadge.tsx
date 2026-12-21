"use client";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { useEffect, useState } from "react";

const listeners = new Map<string, Set<(value: boolean) => void>>();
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
        const active = new Set<string>(res.ok ? (await res.json()).names : []);
        batch.forEach((n) =>
          listeners.get(n)?.forEach((fn) => fn(active.has(n))),
        );
      } catch {
        batch.forEach((n) => listeners.get(n)?.forEach((fn) => fn(false)));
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
  const [active, setActive] = useState("");
  useEffect(() => {
    if (!key) return;
    const update = (v: boolean) => setActive(v ? key : "");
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
  return active && active === key ? (
    <span style={{ marginInlineStart: 4, whiteSpace: "nowrap" }}>
      <MultiPassMark size={18} />
    </span>
  ) : null;
}
