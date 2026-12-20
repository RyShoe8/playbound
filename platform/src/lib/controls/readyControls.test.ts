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
    expect(bundled.tung.schemes).toHaveLength(2);
    expect(bundled.tung.schemes[1]).toMatchObject({scheme:"controller",supported:true});
    expect(bundled.tung.schemes[1].bindings.map((b:{input:string})=>b.input)).toEqual(
      ["Left stick","Right stick","RT / R2","A / Cross","Start / Options"]);
    expect(bundled.tung.schemes[0].scheme).toBe("keyboard");
    expect(bundled.tung.schemes[0].bindings.map((b: {input:string}) => b.input)).toEqual(["Move the mouse", "R"]);
    expect(bundled.tung.schemes[0].sourceUrl).toContain("1840944183789428");
    expect(gameControlsSchema.parse(bundled.tung).unlistedControllerSource).toContain("/4341400/");
  });

  it.each([
    ["unfortunate-spacemen", "controller"],
    ["resident-evil-containment", "controller"],
    ["unmech3", "flightstick"],
  ])("documents the input device without guessing buttons for %s", (slug, scheme) => {
    const controls = gameControlsSchema.parse(bundled[slug]);
    expect(controls.schemes.find(s => s.scheme === scheme)).toMatchObject({
      supported: true, bindings: [], sourceUrl: expect.stringMatching(/^https:/),
    });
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
