import type { PresenceOs } from "@/lib/presence/types";

/** The operating system reported by this exact launcher heartbeat. */
export function supportsReceiver(platforms: string[], os?: string | null) {
  const system = os?.toLowerCase() as PresenceOs;
  return (
    ["windows", "linux", "macos"].includes(system) &&
    platforms.some((platform) => platform.toLowerCase().includes(system))
  );
}
