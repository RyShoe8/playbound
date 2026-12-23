"use client";

import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";

export function GameCompatibilityToggle() {
  const compatibility = useCompatibilityFilter();
  return (
    <div role="group" aria-label="Compatibility">
     <button type="button" aria-pressed={compatibility.mode === "compatible"} onClick={() => compatibility.setMode("compatible")}>This machine</button>
     <button type="button" aria-pressed={compatibility.mode === "all"} onClick={() => compatibility.setMode("all")}>All games</button>
    </div>
  );
}
