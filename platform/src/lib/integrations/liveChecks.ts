import type { IntegrationEntry, IntegrationSystem } from "./types";

// These specific pipeline tasks are performed with players on the live service.
// A changed instruction, failure or missing capability must reopen the block.
const reviewed = new Map([
  ["caesar-iv:tested", "Run a GOG 1.2 city and restore a .c4s save on Windows. Verify the separate Mac build on Apple silicon with macOS 26 or later."],
  ["cossacks-anthology:tested", "Needs the owned anthology. Test dmcr.exe and compare the original with HD v0.1.0 on a compatible 1.35 build."],
  ["motocross-madness-2:tested", "Needs a working disc installation. Test clean launch, RC1 setup and its restore path on a backup copy."],
  ["cossacks-anthology:lan", "Check LAN discovery and a complete skirmish on two matching Back to War 1.35 installations before enabling parties."],
  ["motocross-madness-2:lan", "Confirm discovery and a complete LAN race using two compatible installations. RC1 network support has not been verified."],
  ["cossacks-anthology:cloudSaves", "Windows filters saved for each anthology folder and the separate HD copy. Synthetic restore kept same-named saves separate and preserved settings. Verify an existing .sav in each game, including whether Windows redirects writes to VirtualStore."],
]);

export function liveCheck(slug: string, system: IntegrationSystem, entry: IntegrationEntry,
  systems: Record<IntegrationSystem, IntegrationEntry>, canHost: boolean): IntegrationEntry | undefined {
  if (entry.status !== "blocked" || reviewed.get(slug + ":" + system) !== entry.detail ||
      systems.install.status !== "live" || systems[system].status !== "live") return;
  if (system === "tested") {
    return { status: "todo", source: "Live playtest pending", detail: entry.detail, playerCheck: entry.detail };
  }
  if (system === "lan" && (!canHost || systems.party.status !== "live")) return;
  const playerCheck = system === "lan"
    ? slug === "cossacks-anthology"
      ? "Join by private IPv4 address and finish a Back to War 1.35 skirmish on two Windows PCs."
      : "Join by private IPv4 address and finish a race on matching original Windows installations. Exclude RC1."
    : entry.detail;
  return { ...systems[system], detail: systems[system].detail + " · Player check pending", playerCheck };
}
