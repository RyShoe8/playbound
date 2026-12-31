import { capacity, systemSections } from "@/lib/hardware/display";
import { effectiveHardwareRequirements, hasStructuredRequirements } from "@/lib/hardware/mergeRequirements";
import type { RequirementSpec, RequirementProvenance } from "@/lib/hardware/types";
import { originalMultiplayer } from "@/lib/launcherEnhancements";
import { editionLobbyClients, hasSteamPartyClients } from "@/lib/multiplayer/partyClients";
import { externalPrerequisite } from "@/lib/editionInstalled";
import { getOfficialPartySteps, getMultiplayerAdapter, MULTIPLAYER_ADAPTERS } from "@/lib/multiplayer/adapters";
import type { Subject } from "./context";
import type { PublicEvidence } from "./evidence";

function adapterTypeLabel(type: string) {
  switch (type) {
    case "managed-server": return "Join the same game server.";
    case "direct-ip": return "Use the host’s server address to join.";
    case "virtual-lan": return "PlayBound Connect lets you play as if you were all on the same home network.";
    case "playbound-native": return "Join the match through PlayBound.";
    default: return "Start a party in PlayBound and launch the game together. Once it opens, use the game’s own multiplayer menu to join your friends.";
  }
}

export function multiplayerFacts({ game }: Subject) {
  // The co-op guide belongs to the edition. Keep the retail game's page solo.
  if (Object.hasOwn(editionLobbyClients, game.slug) || hasSteamPartyClients(game.slug)) return;
  if (!Object.hasOwn(MULTIPLAYER_ADAPTERS, game.slug)) return;
  const original = originalMultiplayer(game.slug);
  const type = getMultiplayerAdapter(game.slug).adapterType;
  const modes = {
    local: "The original game lets you play together on one device.",
    lan: "The original game lets you play together on the same network.",
    online: "The original game supports online play.",
  };
  const steps = getOfficialPartySteps(game.slug, null);
  const join = steps.length ? ["Start a party in PlayBound.", ...steps].join(" ") : adapterTypeLabel(type);
  return [original && modes[original], join,
    game.maxPlayers && game.maxPlayers > 1 ? "Up to " + game.maxPlayers + " players can join." : ""].filter(Boolean).join(" ");
}

const sourceLabels = { unverified: "Unverified", developer: "From the developer", community: "Reported by players",
  playbound_verified: "Checked by PlayBound" };
function source(data?: RequirementProvenance) {
  return sourceLabels[data?.source ?? "unverified"] ?? "Unverified";
}
function spec(s?: RequirementSpec) {
  if (!s) return;
  if (s.cpuText && systemSections(s.cpuText).length) return s.cpuText;
  return [s.cpuText || (s.cpuTier && "Processor level " + s.cpuTier), s.gpuText || (s.gpuTier && "Graphics card level " + s.gpuTier),
    s.ramMB && capacity(s.ramMB) + " RAM", s.vramMB && capacity(s.vramMB) + " of video memory", s.storageMB && capacity(s.storageMB) + " of free space",
    s.apis?.join(", "), s.arch?.join(", ")].filter(Boolean).join(" · ");
}
export function hardwareFacts({game, edition, mod}: Subject) {
  const base = edition && externalPrerequisite(edition) ? undefined : game.hardwareRequirements;
  const overlay = edition?.hardwareRequirements, extra = mod?.hardwareRequirements;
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
  const cadence = days > 0 ? `These ${history.length} updates came out about ${(days/(history.length-1)).toFixed(1)} days apart on average.` : undefined;
  return { history, cadence };
}
