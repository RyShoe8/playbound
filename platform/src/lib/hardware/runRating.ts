import { tierRank } from "./tiers";
import type { CompatibilityResult } from "./types";

// Presentation only. Discovery filters, recommendations and telemetry continue
// to use the compatibility engine's original verdicts.
const ranks = [
  { name: "No Chance", meaning: "A required platform feature is missing.", line: "This setup hits a hard stop before the title screen." },
  { name: "Long Shot", meaning: "Well below minimum on a key component.", line: "Even the lowest settings have their work cut out for them." },
  { name: "Might Chug", meaning: "One or more specs fall short.", line: "Try a lower resolution. Give the shadows the day off." },
  { name: "Clears the Bar", meaning: "Meets the minimum requirements.", line: "Start low and turn things up one setting at a time." },
  { name: "Game On", meaning: "Meets the recommended specs.", line: "Start with the recommended settings and get playing." },
  { name: "Smooth Sailing", meaning: "Extra power beyond the recommended specs.", line: "You’ve got room to turn a few settings up." },
  { name: "Absolute Overkill", meaning: "Both CPU and graphics are comfortably ahead.", line: "Your graphics card might think you’re still on the desktop." },
] as const;

export function runRating(result: CompatibilityResult, partial: boolean) {
  const { user, required: { min, recommended: rec } } = result.compared;
  const { verdict, reasons } = result;
  const scale = ranks.map(({name, meaning}) => ({name, meaning}));
  const rank = (level: number) => ({ level, scale, name: ranks[level-1].name, line: ranks[level-1].line });
  const pending = (name: string, line: string) => ({ level: 0, scale, name, line });

  if (verdict === "unsupported") return rank(1);
  const short = reasons.filter(r => r.code.endsWith("_below"));
  if (short.length && short.every(r => r.code === "storage_below") && verdict === "limited") {
    return pending("Make Some Room", "Check the free space below or choose another install drive.");
  }
  const performance = [min, rec].some(s => s?.cpuTier || s?.gpuTier || s?.ramMB || s?.vramMB);
  if (verdict === "unknown" || !performance || partial) {
    return pending("Need More Intel", "We need a few more specs to call this one.");
  }
  if (verdict === "limited") {
    const severe = min && (
      (min.cpuTier && tierRank(min.cpuTier) - tierRank(user.cpuTier) >= 2) ||
      (min.gpuTier && tierRank(min.gpuTier) - tierRank(user.gpuTier) >= 2) ||
      (min.ramMB && user.ramMB != null && user.ramMB <= min.ramMB / 2) ||
      (min.vramMB && user.vramMB != null && user.vramMB <= min.vramMB / 2)
    );
    return rank(severe ? 2 : 3);
  }
  if (verdict === "playable" || !rec) return rank(4);
  if (verdict === "good") return rank(5);

  // An enormous drive or surplus RAM alone says nothing about frame rate.
  const cpu = rec.cpuTier && tierRank(user.cpuTier) - tierRank(rec.cpuTier);
  const gpu = rec.gpuTier && tierRank(user.gpuTier) - tierRank(rec.gpuTier);
  const spareRam = rec.ramMB && user.ramMB != null && user.ramMB >= rec.ramMB * 2;
  return rank(cpu && gpu && cpu > 0 && gpu > 0 && (spareRam || (cpu >= 2 && gpu >= 2)) ? 7 : 6);
}
