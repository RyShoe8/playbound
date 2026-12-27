import { describe, expect, it } from "vitest";
import { checkDisplay } from "./display";
import { evaluateCompatibility, type UserHardwareForCompat } from "./compatibility";
import type { HardwareRequirementsBlock } from "./types";

const game: HardwareRequirementsBlock = {
  min: { os: ["windows"], cpuTier: "low", gpuTier: "low", ramMB: 4096, storageMB: 5000 },
  recommended: { cpuTier: "mid", gpuTier: "mid", ramMB: 8192 },
};
const pc: UserHardwareForCompat = {
  osFamily: "windows", cpuTier: "high", gpuTier: "high", ramMB: 16384, storageMB: 10000,
};
const rate = (overrides: UserHardwareForCompat, req = game) =>
  checkDisplay(evaluateCompatibility({ ...pc, ...overrides }, req)).rating;

describe("Will This Game Run", () => {
  it.each<[UserHardwareForCompat, number, string]>([
    [{ osFamily: "linux" }, 1, "No Chance"],
    [{ ramMB: 2048 }, 2, "Long Shot"],
    [{ gpuTier: "entry" }, 3, "Might Chug"],
    [{ gpuTier: "low" }, 4, "Clears the Bar"],
    [{ cpuTier: "mid", gpuTier: "mid" }, 5, "Game On"],
    [{ cpuTier: "mid" }, 6, "Smooth Sailing"],
    [{}, 7, "Absolute Overkill"],
  ])("rates %o at the right level", (changes, level, name) => {
    const result=rate(changes);
    expect(result).toMatchObject({ name, level });
    expect(result.scale[level-1].name).toBe(name);
  });

  it("separates disk and missing data from hardware ranks", () => {
    expect(rate({ storageMB: 0 })).toMatchObject({ level:0, name:"Make Some Room" });
    expect(rate({ cpuTier: "unknown" })).toMatchObject({ level:0, name:"Need More Intel" });
    expect(rate({}, { min: { os: ["windows"] } }).level).toBe(0);
    expect(rate({}, { min: { ...game.min, arch: ["x64"] } }).level).toBe(0);
    expect(rate({ ramMB:null })).toMatchObject({ level:0 });
    expect(rate({ storageMB: 1000000,ramMB:131072,gpuTier:"entry" }).level).toBe(3);
  });

  it("never treats a missing recommended baseline as a huge performance margin", () => {
    expect(rate({}, {min:game.min}).level).toBe(4);
    expect(rate({ ramMB: 1024 }, { recommended:game.recommended }).level).toBe(3);
  });
});
