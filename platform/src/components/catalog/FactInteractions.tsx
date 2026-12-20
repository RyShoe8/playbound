"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { telemetry } from "@/lib/telemetry";

const assignmentVersion = process.env.NEXT_PUBLIC_CATALOG_ASSIGNMENT || "unassigned";

export function FactInteractions({ children, gameSlug, surface, entitySlug, section = "decision" }: {
  children: ReactNode;
  gameSlug: string;
  surface: "game" | "edition" | "mod";
  entitySlug?: string;
  section?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const seen = useRef("");
  useEffect(() => {
    const key = [gameSlug, surface, entitySlug, section].join("/");
    if (!root.current || !window.IntersectionObserver || seen.current === key) return;
    const observer = new IntersectionObserver(entries => {
      if (seen.current === key || !entries.some(e => e.isIntersecting)) return;
      seen.current = key;
      observer.disconnect();
      telemetry.track("catalog_detail_viewed", { gameSlug, surface, entitySlug, section, cohort: "exposed", assignmentVersion });
    });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [gameSlug, surface, entitySlug, section]);
  function select(name: string) {
    telemetry.track("catalog_detail_selected", { gameSlug, surface, entitySlug, section: name, cohort: "exposed", assignmentVersion });
  }
  return <div ref={root} className="min-w-0" onChange={event => {
    if (event.target instanceof HTMLSelectElement) select("comparison-choice");
  }} onClick={event => {
    const el = event.target instanceof Element ? event.target.closest("a[data-fact],summary") : null;
    if (!el || (el.tagName === "SUMMARY" && el.parentElement?.hasAttribute("open"))) return;
    const name = el.getAttribute("data-fact") ?? el.parentElement?.id;
    if (name) select(name);
  }}>{children}</div>;
}
