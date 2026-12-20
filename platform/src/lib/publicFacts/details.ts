import { effectiveHardwareRequirements, hasStructuredRequirements } from "@/lib/hardware/mergeRequirements";
import type { RequirementSpec, RequirementProvenance } from "@/lib/hardware/types";
import { originalMultiplayer } from "@/lib/launcherEnhancements";
import { getMultiplayerAdapter, isPlayBoundManagedMultiplayer, MULTIPLAYER_ADAPTERS } from "@/lib/multiplayer/adapters";
import type { Subject } from "./context";
import type { PublicEvidence } from "./evidence";

export function adapterTypeLabel(type: string) {
  switch (type) {
    case "managed-server": return "dedicated server";
    case "direct-ip": return "direct connect";
    case "virtual-lan": return "LAN-only (bridged over Connect)";
    case "playbound-native": return "PlayBound-built multiplayer";
    default: return "the game's own service";
  }
}
export function multiplayerFacts({ game }: Subject) {
  if (!Object.hasOwn(MULTIPLAYER_ADAPTERS, game.slug)) return;
  const original = originalMultiplayer(game.slug);
  const method = isPlayBoundManagedMultiplayer(game.slug) ? adapterTypeLabel(getMultiplayerAdapter(game.slug).adapterType)
    : "Party presence and launch only. Multiplayer uses the game’s own service.";
  return [original && "Original mode · " + ({ local: "Same device", lan: "Local network", online: "Online" }[original]),
    "Connection · " + method, game.maxPlayers && "Listed player limit · " + game.maxPlayers].filter(Boolean).join(" · ");
}

const sourceLabels = { unverified: "Unverified", developer: "Developer documented", community: "Community reported",
  playbound_verified: "PlayBound verified" };
function source(data?: RequirementProvenance) {
  return sourceLabels[data?.source ?? "unverified"] ?? "Unverified";
}
function spec(s?: RequirementSpec) {
  if (!s) return;
  return [s.cpuText || (s.cpuTier && "CPU tier " + s.cpuTier), s.gpuText || (s.gpuTier && "GPU tier " + s.gpuTier),
    s.ramMB && s.ramMB + " MB RAM", s.vramMB && s.vramMB + " MB VRAM", s.storageMB && s.storageMB + " MB storage",
    s.apis?.join(", "), s.arch?.join(", ")].filter(Boolean).join(" · ");
}
export function hardwareFacts({game, edition, mod}: Subject) {
  const base = game.hardwareRequirements, overlay = edition?.hardwareRequirements, extra = mod?.hardwareRequirements;
  if (mod?.editionSlug && !edition) return [];
  const requirements = effectiveHardwareRequirements(base, overlay, extra ? [extra] : []);
  if (!hasStructuredRequirements(requirements)) return [];
  const inputs = [hasStructuredRequirements(base) && "Game · " + source(base?.provenance),
    hasStructuredRequirements(overlay) && "Edition · " + source(overlay?.provenance),
    extra?.additional && "Mod · " + source(extra.provenance)].filter(Boolean).join(" / ");
  const target = requirements.target;
  const fields = {
    "Minimum": spec(requirements.min),
    "Recommended": spec(requirements.recommended),
    "Performance target": target && [target.resolution, target.preset, target.fps && target.fps + " FPS"].filter(Boolean).join(" · "),
    "Sources": inputs,
  };
  return Object.entries(fields).filter((e): e is [string,string] => !!e[1]);
}

export function releaseSummary(item: PublicEvidence) {
  const history = [...(item.releases ?? [])].sort((a,b) => b.date.localeCompare(a.date));
  const days = history.length >= 3 ? (Date.parse(history[0].date) - Date.parse(history.at(-1)!.date)) / 86400000 : 0;
  const cadence = days > 0 ? `Average gap across these ${history.length} documented releases · ${(days/(history.length-1)).toFixed(1)} days` : undefined;
  return { history, cadence };
}
