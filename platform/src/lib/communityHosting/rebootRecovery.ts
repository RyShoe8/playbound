import type { ManagedHostStatus } from "@/lib/gameHost/client";

// The agent emits this only when the saved Linux boot ID changed. A lost
// process on the same boot and a failed start both remain real failures.
export const REBOOT_NOTICE = "Managed runtime is unavailable after the VPS reboot";

export function lostOnReboot(job: ManagedHostStatus | undefined) {
  return job?.status === "failed" && job.error === REBOOT_NOTICE;
}

// Only profiles already admitted by the normal rotation rules enter here.
// Keep the normal priority order within each group.
export function recoveryOrder(
  rebooted: ReadonlySet<string>,
  cooling: (key: string) => boolean,
) {
  const rank = (key: string) => cooling(key) ? 2 : rebooted.has(key) ? 0 : 1;
  return (a: { key: string }, b: { key: string }) => rank(a.key) - rank(b.key);
}

export function rebootEvent(regionKey: string, profiles: ReadonlySet<string>) {
  if (!profiles.size) return null;
  return {
    event: "community_server_host_reboot",
    properties: {
      source: "website", area: "hosting", phase: "reconcile", regionKey,
      interruptedRooms: profiles.size,
      profiles: [...profiles].sort().join(", ").slice(0, 500),
    },
  };
}
