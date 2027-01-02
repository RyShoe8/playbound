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
  it("labels Death Rover as a suggested layout and keeps authored gamepad bindings", () => {
    const base = game("death-rover");
    const pad = withInputGuide(base).controls?.schemes.find(s => s.scheme === "controller");
    expect(pad).toMatchObject({ layout: "Suggested layout", sourceUrl: "https://store.steampowered.com/app/5715370/" });
    expect(pad?.bindings?.find(b => b.input === "LT / L2")?.action).toContain("magnet");
    const custom = game("death-rover", { scheme: "controller", supported: true, bindings: [{ input: "A", action: "Shoot" }] });
    expect(withInputGuide(custom)).toBe(custom);
  });

  it.each([
    ["dystopia","Run second hacking program","2"],
    ["zombie-panic","Reload","R"],
    ["battalion-legacy","Lean right","E"],
    ["broke-protocol","Open interactions","Middle mouse button"],
    ["might-and-magic-4-5-world-of-xeen","Rest","R"],
    ["nova-life-amboise","Walk","Z / Q / S / D"],
    ["pirates-vikings-and-knights-ii","Use a charged special","Middle mouse button"],
    ["project-5-sightseer","Send a scout drone","V"],
  ])("adds %s shortcuts to an empty record without claiming automatic controller support", (slug,action,input) => {
    const result = withInputGuide({slug} as Game);
    if (slug === "zombie-panic") expect(result.controls?.schemes[0].layout).toBe("Suggested layout");
    expect(result.controls?.schemes).toMatchObject([{scheme:"keyboard",sourceUrl:expect.stringMatching(/^https:\/\//)}]);
    expect(result.controls?.schemes[0].bindings).toContainEqual({action,input});
    expect(result.controls?.guideMode).toBe("manual");
    expect(result.controls?.manualLayout?.some(b=>b.action === action+" ("+input+")")).toBe(true);
    expect(result.hasControllerSupport).toBeUndefined();
  });
  it("keeps Valor’s native layout separate from the manual Medieval Lands mouse layout", () => {
    const apply = (slug: string) => withInputGuide({ ...game(slug), features: [], hasControllerSupport: undefined,
      controls: { schemes: [keyboard], unlistedControllerSource: "https://example.org" } });
    const valor = apply("valor-mmo");
    expect(valor.hasControllerSupport).toBe(true);
    expect(valor.controls?.schemes.find(s => s.scheme === "controller")).toMatchObject({
      supported: true, sourceUrl: "https://www.valormmo.com/whats-new",
    });
    const lands = apply("medieval-lands");
    expect(lands.hasControllerSupport).toBeUndefined();
    expect(lands.controls?.schemes).toEqual([keyboard]);
    expect(lands.controls?.manualLayout?.map(b => b.input)).toEqual(["Right stick", "RT", "Left stick"]);
  });
  it.each([
    ["caesar-iv", "Reset the camera (Home)"],
    ["cossacks-anthology", "Toggle transparent buildings (O)"],
  ])("keeps %s manual mappings separate from native gamepad support", (slug, action) => {
    const base = { ...game(slug), hasControllerSupport: undefined, features: ["Singleplayer"] };
    const guided = withInputGuide(base);
    expect(guided.controls?.manualLayout).toContainEqual({ input: "Y", action });
    expect(guided.hasControllerSupport).toBeUndefined();
    expect(guided.controls?.schemes).toEqual([keyboard]);
    expect(guided.features).toEqual(base.features);
    expect(withInputGuide({ ...base, controls: undefined }).controls).toBeUndefined();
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

describe("gamepad documentation without desktop defaults", () => {
  it.each(["cubic-odyssey", "path-of-titans", "blackwake", "cs2d",
    "dysterra", "no-love-lost", "pre-fortress-2", "caravan-sandwitch", "smith-and-winston", "easy-red-2", "arcane-merchant", "metal-slug-4", "risk-of-rain-2"])(
    "%s has a sourced suggestion and respects explicit overrides", slug => {
      const base = { slug } as Game;
      const guided = withInputGuide(base);
      const pad = guided.controls?.schemes[0];
      expect(pad).toMatchObject({ scheme: "controller", supported: true, layout: "Suggested layout" });
      expect(pad?.sourceUrl).toMatch(/^https:/);
      expect(pad?.verified).not.toBe(true);
      expect(withInputGuide(guided)).toBe(guided);
      const denied = { ...base, hasControllerSupport: false };
      expect(withInputGuide(denied)).toBe(denied);
    });
  it("keeps the 2005 Battlefront manual separate from the suggested controller layout", () => {
    const guided = withInputGuide({ slug: "star-wars-battlefront-ii-classic-2005" } as Game);
    expect(guided.controls?.schemes.map(s => s.scheme)).toEqual(["keyboard"]);
    expect(guided.controls?.manualLayout).toContainEqual({ input:"Y", action:"Enter or exit vehicle (E)" });
    expect(guided.hasControllerSupport).not.toBe(true);
  });
});

it("keeps Jedi Academy joystick suggestions separate from keyboard defaults", () => {
  const guided = withInputGuide({ slug: "star-wars-jedi-knight-jedi-academy" } as Game);
  expect(guided.controls?.schemes).toMatchObject([
    { scheme: "keyboard", layout: "Default layout", sourceUrl: expect.stringContaining("strategywiki") },
    { scheme: "controller", layout: "Suggested layout", sourceUrl: expect.stringContaining("6020") },
  ]);
});
