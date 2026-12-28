import { apiNames } from "../../../public/library-owned/pcCheck.mjs";
import { capacity } from "./display";
import { hasStructuredRequirements } from "./mergeRequirements";
import { tierMeets, tierRank } from "./tiers";
import type {
  CompatibilityReason,
  CompatibilityResult,
  CompatibilityVerdict,
  HardwareRequirementsBlock,
  PerformanceTierOrUnknown,
  RequirementSpec,
} from "./types";

export type UserHardwareForCompat = {
  osFamily?: string | null;
  arch?: string | null;
  cpuDisplay?: string | null;
  cpuTier?: PerformanceTierOrUnknown | null;
  gpuDisplay?: string | null;
  gpuTier?: PerformanceTierOrUnknown | null;
  vramMB?: number | null;
  ramMB?: number | null;
  storageMB?: number | null;
  apis?: string[] | null;
};

function reason(
  code: string,
  severity: CompatibilityReason["severity"],
  message: string
): CompatibilityReason {
  return { code, severity, message };
}

function meetsNumber(user: number | null | undefined, required: number | null | undefined): boolean | null {
  if (required == null) return null;
  if (user == null) return null;
  return user >= required;
}

function formatMem(mb: number | null | undefined): string {
  return mb == null ? "unknown" : capacity(mb);
}

const PLAYABLE_SUMMARY =
  "Your PC meets the minimum requirements. You may need reduced settings.";

/** Reasons shown under the verdict, excluding the summary sentence. */
export function visibleCompatibilityReasons(result: CompatibilityResult): CompatibilityReason[] {
  const summary = result.summary?.trim();
  const seen = new Set<string>();
  const out: CompatibilityReason[] = [];
  for (const r of result.reasons || []) {
    if (summary && r.message === summary) continue;
    if (seen.has(r.message)) continue;
    seen.add(r.message);
    out.push(r);
  }
  return out.slice(0, 6);
}

function evaluateSpec(
  user: UserHardwareForCompat,
  spec: RequirementSpec,
  label: "minimum" | "recommended"
): { ok: boolean; hardFail: boolean; unknown: boolean; reasons: CompatibilityReason[] } {
  const reasons: CompatibilityReason[] = [];
  let hardFail = false;
  let unknown = false;
  let failures = 0;
  let checks = 0;

  if (spec.os?.length) {
    checks += 1;
    const fam = (user.osFamily || "").toLowerCase();
    if (!fam || fam === "unknown") {
      unknown = true;
      reasons.push(reason("os_unknown", "warn", `We couldn’t check your operating system.`));
    } else if (!spec.os.includes(fam as never)) {
      hardFail = true;
      failures += 1;
      reasons.push(
        reason(
          "os_unsupported",
          "error",
          `This game’s ${label} requirements list ${spec.os.join("/")}, but your PC reports ${fam}.`
        )
      );
    }
  }

  if (spec.arch?.length) {
    checks += 1;
    const arch = (user.arch || "").toLowerCase();
    if (!arch || arch === "unknown") {
      unknown = true;
      reasons.push(reason("arch_unknown", "warn", "We couldn’t check your processor architecture."));
    } else if (!spec.arch.includes(arch as never)) {
      hardFail = true;
      failures += 1;
      reasons.push(
        reason(
          "arch_unsupported",
          "error",
          `This game needs ${spec.arch.join("/")} support. Your PC uses ${arch}.`
        )
      );
    }
  }

  if (spec.cpuTier) {
    checks += 1;
    const m = tierMeets(user.cpuTier, spec.cpuTier);
    if (m === null) {
      unknown = true;
      reasons.push(
        reason("cpu_unknown", "warn", `We couldn’t compare your processor. Check the models listed below.`)
      );
    } else if (!m) {
      failures += 1;
      reasons.push(
        reason(
          "cpu_below",
          "warn",
          `Your processor falls short of the ${label} requirement${spec.cpuText ? ` (${spec.cpuText})` : ""}.`
        )
      );
    } else {
      reasons.push(
        reason(
          "cpu_ok",
          "info",
          `Your CPU meets the ${label} requirement${spec.cpuText ? ` (${spec.cpuText})` : ""}.`
        )
      );
    }
  }

  if (spec.gpuTier) {
    checks += 1;
    const m = tierMeets(user.gpuTier, spec.gpuTier);
    if (m === null) {
      unknown = true;
      reasons.push(
        reason("gpu_unknown", "warn", `We couldn’t compare your graphics card. Check the models listed below.`)
      );
    } else if (!m) {
      failures += 1;
      reasons.push(
        reason(
          "gpu_below",
          "warn",
          `Your graphics card falls short of the ${label} requirement${spec.gpuText ? ` (${spec.gpuText})` : ""}.`
        )
      );
    } else {
      reasons.push(
        reason(
          "gpu_ok",
          "info",
          `Your GPU meets the ${label} requirement${spec.gpuText ? ` (${spec.gpuText})` : ""}.`
        )
      );
    }
  }

  if (spec.ramMB) {
    checks += 1;
    const m = meetsNumber(user.ramMB, spec.ramMB);
    if (m === null) {
      unknown = true;
    } else if (!m) {
      failures += 1;
      reasons.push(
        reason(
          "ram_below",
          "warn",
          `Your PC has ${formatMem(user.ramMB)} of memory. The ${label} is ${formatMem(spec.ramMB)}.`
        )
      );
    } else {
      reasons.push(
        reason(
          "ram_ok",
          "info",
          `Your ${formatMem(user.ramMB)} RAM meets the ${label} ${formatMem(spec.ramMB)} requirement.`
        )
      );
    }
  }

  if (spec.storageMB) {
    checks += 1;
    const m = meetsNumber(user.storageMB, spec.storageMB);
    if (m === null) {
      unknown = true;
    } else if (!m) {
      failures += 1;
      reasons.push(
        reason(
          "storage_below",
          "warn",
          `Your install drive has ${formatMem(user.storageMB)} free. The ${label} is ${formatMem(spec.storageMB)}.`
        )
      );
    } else {
      reasons.push(
        reason(
          "storage_ok",
          "info",
          `Your ${formatMem(user.storageMB)} free storage meets the ${label} ${formatMem(spec.storageMB)} requirement.`
        )
      );
    }
  }

  if (spec.vramMB) {
    checks += 1;
    const m = meetsNumber(user.vramMB, spec.vramMB);
    if (m === null) {
      unknown = true;
    } else if (!m) {
      failures += 1;
      reasons.push(
        reason(
          "vram_below",
          "warn",
          `Your graphics card has ${formatMem(user.vramMB)} of video memory. The ${label} is ${formatMem(spec.vramMB)}.`
        )
      );
    }
  }

  if (spec.apis?.length) {
    checks += 1;
    const userApis = new Set((user.apis || []).map((a) => a.toLowerCase()));
    if (!userApis.size) {
      // Do not claim a perfect rating when a required API was never checked.
      unknown = true;
      reasons.push(reason("api_unknown", "warn", apiNames(spec.apis.join(", ")) + " support hasn’t been verified on this PC."));
    } else {
      const missing = spec.apis.filter((a) => !userApis.has(a.toLowerCase()));
      if (missing.length) {
        hardFail = true;
        failures += 1;
        reasons.push(
          reason("api_unsupported", "error", `We couldn’t find ${apiNames(missing.join(", "))} support on your PC.`)
        );
      }
    }
  }

  const ok = checks > 0 && failures === 0 && !hardFail;
  return { ok, hardFail, unknown, reasons };
}

function pickSummary(verdict: CompatibilityVerdict, reasons: CompatibilityReason[]): string {
  const primary =
    reasons.find((r) => r.severity === "error") ||
    reasons.find((r) => r.severity === "warn") ||
    reasons.find((r) => r.severity === "info");
  if (primary) return primary.message;
  switch (verdict) {
    case "excellent":
      return "Your PC substantially exceeds the recommended requirements.";
    case "good":
      return "Your PC meets or exceeds the recommended requirements.";
    case "playable":
      return "Your PC meets the minimum requirements. You may need reduced settings.";
    case "limited":
      return "Your PC is near or below the minimum requirements.";
    case "unsupported":
      return "This game has a known incompatibility with your PC.";
    default:
      return "PlayBound doesn’t have enough reliable information to judge compatibility yet.";
  }
}

/**
 * Conservative tier-based compatibility. Never fabricates confidence when data is missing.
 */
export function evaluateCompatibility(
  user: UserHardwareForCompat | null | undefined,
  requirements: HardwareRequirementsBlock | null | undefined
): CompatibilityResult {
  const compared = {
    user: {
      cpu: user?.cpuDisplay ?? null,
      cpuTier: user?.cpuTier ?? null,
      gpu: user?.gpuDisplay ?? null,
      gpuTier: user?.gpuTier ?? null,
      ramMB: user?.ramMB ?? null,
      storageMB: user?.storageMB ?? null,
      vramMB: user?.vramMB ?? null,
      os: user?.osFamily ?? null,
    },
    required: {
      min: requirements?.min ?? null,
      recommended: requirements?.recommended ?? null,
      target: requirements?.target ?? null,
    },
  };

  if (!user) {
    return {
      verdict: "unknown",
      reasons: [reason("no_profile", "info", "Connect the PlayBound launcher to check this game on your PC.")],
      summary: "Connect the PlayBound launcher to check this game on your PC.",
      compared,
    };
  }

  if (!hasStructuredRequirements(requirements)) {
    return {
      verdict: "unknown",
      reasons: [
        reason(
          "no_requirements",
          "info",
          "We don’t have enough information to check this game yet."
        ),
      ],
      summary: "We don’t have enough information to check this game yet.",
      compared,
    };
  }

  const min = requirements!.min;
  const rec = requirements!.recommended;
  const allReasons: CompatibilityReason[] = [];

  const minEval = min ? evaluateSpec(user, min, "minimum") : null;
  const recEval = rec ? evaluateSpec(user, rec, "recommended") : null;
  // A recommended pass already conveys the same component's minimum pass.
  // Keep minimum passes when recommended fails, so the distinction stays visible.
  const recommendedPasses = new Set(recEval?.reasons.filter(r => r.code.endsWith("_ok")).map(r => r.code));
  if (minEval) allReasons.push(...minEval.reasons.filter(r => !recommendedPasses.has(r.code)));
  if (recEval) allReasons.push(...recEval.reasons);

  if (minEval?.hardFail || recEval?.hardFail) {
    const verdict: CompatibilityVerdict = "unsupported";
    return {
      verdict,
      reasons: allReasons,
      summary: pickSummary(verdict, allReasons),
      compared,
    };
  }

  // Prefer recommended path when present
  if (rec && recEval) {
    if (recEval.ok && !minEval?.reasons.some(r => r.code.endsWith("_below"))) {
      const cpuBoost =
        rec.cpuTier && user.cpuTier && user.cpuTier !== "unknown"
          ? tierRank(user.cpuTier) >= tierRank(rec.cpuTier) + 1
          : false;
      const gpuBoost =
        rec.gpuTier && user.gpuTier && user.gpuTier !== "unknown"
          ? tierRank(user.gpuTier) >= tierRank(rec.gpuTier) + 1
          : false;
      const ramBoost = rec.ramMB && user.ramMB != null ? user.ramMB >= rec.ramMB * 1.5 : false;
      const excellent = (gpuBoost || cpuBoost) && (ramBoost || !rec.ramMB);
      const verdict: CompatibilityVerdict = excellent ? "excellent" : "good";
      if (excellent) {
        allReasons.unshift(
          reason(
            "exceeds_recommended",
            "info",
            "Your hardware is significantly above the recommended requirements."
          )
        );
      }
      return { verdict, reasons: allReasons, summary: pickSummary(verdict, allReasons), compared };
    }
  }

  if (min && minEval) {
    if (minEval.ok) {
      const verdict: CompatibilityVerdict = "playable";
      return { verdict, reasons: allReasons, summary: PLAYABLE_SUMMARY, compared };
    }
    // Failed min
    if (minEval.unknown && !minEval.reasons.some((r) => r.code.endsWith("_below"))) {
      return {
        verdict: "unknown",
        reasons: allReasons,
        summary: pickSummary("unknown", allReasons),
        compared,
      };
    }
    return {
      verdict: "limited",
      reasons: allReasons,
      summary: pickSummary("limited", allReasons),
      compared,
    };
  }

  // Only recommended existed and failed
  if (rec && recEval && !recEval.ok) {
    if (recEval.unknown) {
      return {
        verdict: "unknown",
        reasons: allReasons,
        summary: pickSummary("unknown", allReasons),
        compared,
      };
    }
    return {
      verdict: "limited",
      reasons: allReasons,
      summary: pickSummary("limited", allReasons),
      compared,
    };
  }

  return {
    verdict: "unknown",
    reasons: allReasons,
    summary: pickSummary("unknown", allReasons),
    compared,
  };
}
