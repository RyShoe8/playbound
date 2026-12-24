import { describe, expect, it } from "vitest";
import type { Game } from "@/lib/data/types";
import { inputGuides, withInputGuide } from "./inputGuides";
import type { ControlSchemeBlock } from "./types";

const keyboard: ControlSchemeBlock = { scheme: "keyboard", supported: true,
  bindings: [{ action: "Example", input: "E" }] };
function game(slug: string, ...extra: ControlSchemeBlock[]) {
  return { slug, features: ["Controller Support", "PlayBound Controller Support", "Mods"], hasControllerSupport: true,
    controls: { schemes: [keyboard, ...extra] } } as Game;
}

describe("catalog input guidance", () => {
  it("does not translate a touch guide into a negative native controller claim", () => {
    const original = game("super-nova-strike", { scheme: "touch", supported: true, bindings: [{ action: "Steer", input: "Drag" }] });
    original.controls!.unlistedControllerSource = "https://borgmobile.com/apps/super-nova-strike";
    original.hasControllerSupport = undefined;
    const result = withInputGuide(original);
    expect(result.hasControllerSupport).toBeUndefined();
    expect(result.controls?.guideMode).toBe("touch");
    expect(result.controls?.schemes).toEqual(original.controls?.schemes);
  });
  it.each(Object.entries(inputGuides))("%s keeps saved controls and separates recommendations from hardware checks", (slug, guide) => {
    const player: ControlSchemeBlock = { scheme: "controller", supported: true, bindings: [{action: "My action", input: "X"}] };
    const original = game(slug, player);
    expect(withInputGuide(original)).toBe(original);
    const device = guide.mode;
    const extra: ControlSchemeBlock[] = device === "wheel" || device === "flightstick" || device === "touch"
      ? [{ scheme: device, supported: true, bindings: [{ action: "Device action", input: "Device input" }] }] : [];
    const base = game(slug, ...extra);
    const guided = withInputGuide(base);
    expect(withInputGuide(guided)).toBe(guided);
    expect(guided.controls?.schemes[0]).toBe(keyboard);
    expect(guided.controls?.guideMode).toBe(device);
    expect(guided.controls?.schemes.some(s => s.verified)).toBe(false);
    if (["setup", "writer", "native"].includes(device)) {
      expect(guided.controls?.schemes.find(b => b.scheme === "controller")?.bindings.length).toBeGreaterThan(1);
    } else {
      expect(guided.hasControllerSupport).not.toBe(true);
      expect(guided.features).toEqual(["Mods"]);
      expect(base.features).toHaveLength(3);
      expect(guided.controls?.schemes.some(s => s.scheme === "controller")).toBe(false);
    }
    if (device === "manual") expect(guided.controls?.manualLayout?.length).toBeGreaterThan(1);
    for (const b of guide.bindings) {
      expect(b.action.trim()).toBeTruthy();
      expect(b.input.trim()).toBeTruthy();
    }
  });

  it("leaves missing device evidence and unsupported schemes alone", () => {
    const wheel = game("richard-burns-rally-rally-sim-fans");
    expect(withInputGuide(wheel)).toBe(wheel);
    const denied = game("factorio", { scheme: "controller", supported: false, bindings: [] });
    expect(withInputGuide(denied)).toBe(denied);
  });
});
