import { createRequire } from "node:module";
import { VK_NAMES } from "./vocab";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { controlProfileSchema } from "./schema";

/**
 * `ControlProfile` is the machine-readable recipe the launcher's Input
 * Engine actually runs — unlike the human-readable `controls/schema.ts`
 * block, a bad value here doesn't just render wrong, it silently does
 * nothing (or the wrong thing) in a real game. These checks protect the two
 * failure modes worth catching at save time.
 */

function baseProfile() {
  return {
    gameSlug: "dune-legacy",
    name: "PlayBound Recommended",
    version: "1.0.0",
    actions: [{ id: "interact", label: "Interact", output: { type: "key", vk: "E" } }],
    bindings: [{ actionId: "interact", physicalInput: "A" }],
  };
}

describe("controlProfileSchema", () => {
  it("matches every virtual key the launcher can emit", () => {
    const { VK } = createRequire(import.meta.url)("../../../../launcher/services/inputEngine/vkCodes.js");
    expect([...VK_NAMES].sort()).toEqual(Object.keys(VK).sort());
  });
  it("accepts the Enemy Territory controller preview as a keyboard-and-mouse profile", () => {
    const profile = JSON.parse(readFileSync(join(process.cwd(), "../launcher/services/inputEngine/profiles/wolfenstein-enemy-territory.json"), "utf8"));
    const result = controlProfileSchema.parse(profile);
    expect(result.status).toBe("testing");
    expect(result.stickMouseSettings?.enabled).toBe(true);
    expect(result.bindings.some((binding) => binding.physicalInput === "RT")).toBe(true);
  });
  it("accepts the OutRun pilot with mouse movement disabled", () => {
    const pilot = JSON.parse(readFileSync(join(process.cwd(), "../launcher/services/inputEngine/profiles/outrun.json"), "utf8"));
    const result = controlProfileSchema.parse(pilot);
    expect(result.status).toBe("testing");
    expect(result.stickMouseSettings?.enabled).toBe(false);
    expect(result.bindings).toHaveLength(12);
    expect(result.bindings.some((binding) => binding.physicalInput === "A")).toBe(false);
  });
  it("accepts the Shadow Warrior DOSBox preview", () => {
    const profile = JSON.parse(readFileSync(join(process.cwd(), "../launcher/services/inputEngine/profiles/shadow-warrior-classic-complete.json"), "utf8"));
    const result = controlProfileSchema.parse(profile);
    expect(result.status).toBe("testing");
    expect(result.stickMouseSettings?.enabled).toBe(false);
  });
  it.each(["visual-pinball-x", "holocure"])("keeps native input active for %s", slug => {
    const raw = readFileSync(join(process.cwd(), "../launcher/services/inputEngine/profiles", slug + ".json"), "utf8");
    expect(controlProfileSchema.parse(JSON.parse(raw)).supplementsNativePad).toBe(true);
  });

  it("accepts one wheel notch per press in either direction", () => {
    const check = (delta?: number) => controlProfileSchema.safeParse({ ...baseProfile(),
      actions: [{ id: "interact", label: "Scroll", output: { type: "mouseWheel", delta } }] }).success;
    expect(check(120)).toBe(true);
    expect(check(-120)).toBe(true);
    expect(check()).toBe(false);
    expect(check(0)).toBe(false);
    expect(check(999)).toBe(false);
  });

  it("rejects unreachable layers and ambiguous actions", () => {
    const p = baseProfile();
    const layer = { name: "Shift", trigger: "LB", bindings: p.bindings };
    for (const contexts of [[layer, layer], [{ ...layer, trigger: "RT" }], [{ ...layer, trigger: "LEFT_UP" }]]) {
      expect(controlProfileSchema.safeParse({ ...p, contexts }).success).toBe(false);
    }
    expect(controlProfileSchema.safeParse({ ...p, actions: [...p.actions, ...p.actions] }).success).toBe(false);
  });

  it("accepts a minimal valid profile", () => {
    const result = controlProfileSchema.safeParse(baseProfile());
    expect(result.success).toBe(true);
  });

  it("rejects a binding that references an action id which doesn't exist", () => {
    const profile = baseProfile();
    profile.bindings = [{ actionId: "doesNotExist", physicalInput: "A" }];
    const result = controlProfileSchema.safeParse(profile);
    expect(result.success).toBe(false);
  });

  it("rejects an unknown physical button name", () => {
    const profile = baseProfile();
    profile.bindings = [{ actionId: "interact", physicalInput: "TRIGGER_9" }];
    const result = controlProfileSchema.safeParse(profile);
    expect(result.success).toBe(false);
  });

  it("rejects an unknown virtual-key name in a key output", () => {
    const profile = baseProfile();
    profile.actions[0].output = { type: "key", vk: "NotARealKey" };
    const result = controlProfileSchema.safeParse(profile);
    expect(result.success).toBe(false);
  });

  it("requires a mouseButton output to name a button", () => {
    const profile = baseProfile();
    // @ts-expect-error deliberately missing vk/button for schema validation
    profile.actions[0].output = { type: "mouseButton" };
    const result = controlProfileSchema.safeParse(profile);
    expect(result.success).toBe(false);
  });

  it("rejects a verified profile with no bindings or contexts — it would silently do nothing in-game", () => {
    const profile = baseProfile();
    profile.bindings = [];
    const result = controlProfileSchema.safeParse({ ...profile, status: "verified", antiCheatCompatibility: "verified" });
    expect(result.success).toBe(false);
  });

  it("accepts a verified profile whose only bindings live inside a context", () => {
    const profile = baseProfile();
    profile.bindings = [];
    const withContext = {
      ...profile,
      status: "verified",
      antiCheatCompatibility: "verified",
      testedControllers: ["Xbox Wireless Controller"],
      contexts: [
        {
          name: "menu",
          trigger: "LB",
          bindings: [{ actionId: "interact", physicalInput: "A" }],
        },
      ],
    };
    const result = controlProfileSchema.safeParse(withContext);
    expect(result.success).toBe(true);
  });

  it("allows live mappings before hardware testing but requires compatibility review", () => {
    expect(controlProfileSchema.safeParse({ ...baseProfile(), status: "verified" }).success).toBe(false);
    expect(controlProfileSchema.safeParse({ ...baseProfile(), status: "verified", antiCheatCompatibility: "verified", testedControllers: [] }).success).toBe(true);
  });

  it("rejects a context binding that references an unknown action, same as a base binding", () => {
    const profile = baseProfile();
    const withBadContext = {
      ...profile,
      contexts: [
        {
          name: "menu",
          trigger: "LB",
          bindings: [{ actionId: "ghost", physicalInput: "A" }],
        },
      ],
    };
    const result = controlProfileSchema.safeParse(withBadContext);
    expect(result.success).toBe(false);
  });

  it("defaults platform, inputStrategy and status when omitted", () => {
    const result = controlProfileSchema.parse(baseProfile());
    expect(result.platform).toBe("windows");
    expect(result.inputStrategy).toBe("keyboard_mouse");
    expect(result.status).toBe("draft");
  });

  it("accepts left-stick movement and analog triggers as physical inputs", () => {
    const result = controlProfileSchema.safeParse({
      ...baseProfile(),
      bindings: [{ actionId: "interact", physicalInput: "LEFT_UP" }, { actionId: "interact", physicalInput: "RT" }],
    });
    expect(result.success).toBe(true);
  });
});
