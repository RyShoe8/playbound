import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gameControlsSchema } from "./schema";

// A researched binding is not a physical-device test. Keep that distinction
// across the catalog wave and the offline launcher copy.
const bundled = JSON.parse(readFileSync(path.resolve(process.cwd(), "../launcher/services/readyGameControls.json"), "utf8"));

describe("Ready-game control documentation", () => {
  it.each(Object.entries(bundled))("validates %s without inventing hardware verification", (_slug, raw) => {
    const controls = gameControlsSchema.parse(raw);
    for (const scheme of controls.schemes) {
      expect(scheme.verified).not.toBe(true);
      if (scheme.bindings.length) expect(scheme.sourceUrl).toMatch(/^https:\/\//);
    }
  });

  it("keeps generic shooter inputs out of games whose defaults remain unknown", () => {
    for (const slug of ["tung", "resident-evil-containment"]) {
      expect(bundled[slug].schemes).toEqual([]);
      expect(bundled[slug].notes.length).toBeGreaterThan(0);
    }
  });

  it("keeps native wheel calibration separate from a fabricated universal button map", () => {
    const wheel = bundled.librecorsa.schemes.find((scheme: { scheme: string }) => scheme.scheme === "wheel");
    expect(wheel.supported).toBe(true);
    expect(wheel.bindings).toEqual([]);
    expect(wheel.notes).toContain("calibrate");
  });

  it("keeps the pending catalog controls identical to the launcher copy", () => {
    const wave = JSON.parse(readFileSync(path.resolve(process.cwd(), "scripts/catalog-wave.pending.json"), "utf8"));
    // The catalog action clears this one-use wave after applying it.
    if (wave.id !== "ready-game-controls-2026-12-02") return;
    expect(wave.operations).toHaveLength(Object.keys(bundled).length);
    for (const op of wave.operations) {
      expect(op.kind).toBe("game");
      expect(op.expected.controls).toBeNull();
      expect(op.set.controls).toEqual(bundled[op.key]);
      expect(Object.keys(op.set).sort()).toEqual(op.key === "initial-unity" ? ["controls", "features"] : ["controls"]);
    }
  });
});
