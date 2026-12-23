"use client";

import { useDiscoveryMode } from "@/hooks/useDiscoveryMode";

export function DiscoveryModeToggle() {
  const discovery = useDiscoveryMode();
  return (
    <div role="group" aria-label="Discovery">
     <button type="button" aria-pressed={discovery.mode !== "FREE"} onClick={() => discovery.setMode("ALL")}>All</button>
     <button type="button" aria-pressed={discovery.mode === "FREE"} onClick={() => discovery.setMode("FREE")}>Free</button>
    </div>
  );
}
