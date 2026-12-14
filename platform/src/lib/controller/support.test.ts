import { describe, it, expect } from "vitest";
import { supportsController, supportsFlightstick } from "./support";

describe("supportsController", () => {
  it("detects controller support in features and tags", () => {
    expect(supportsController({ features: ["Controller Support"] })).toBe(true);
    expect(supportsController({ features: ["Flightstick Support"] })).toBe(true);
    expect(supportsController({ tags: ["Gamepad"] })).toBe(true);
    expect(supportsController({ tags: ["HOTAS"] })).toBe(true);
    expect(supportsController({ tags: ["Joystick"] })).toBe(true);
  });

  it("returns false for non-controller games", () => {
    expect(supportsController({ features: ["Singleplayer"], tags: ["RTS"] })).toBe(false);
    expect(supportsController(null)).toBe(false);
    expect(supportsController({})).toBe(false);
  });

  it("respects explicit hasControllerSupport boolean override", () => {
    expect(supportsController({ hasControllerSupport: false, features: ["Controller Support"] })).toBe(false);
    expect(supportsController({ hasControllerSupport: true, features: [] })).toBe(true);
  });
});

describe("documented controls schemes", () => {
  const controls = (scheme: string, supported: boolean) => ({ schemes: [{ scheme: "keyboard", supported: true }, { scheme, supported }] });

  it("counts a documented controller scheme when the flag and features are silent", () => {
    // Castlevania: Simon's Destiny shape: no flag, no controller feature, a controls page with a pad layout.
    expect(supportsController({ hasControllerSupport: null, features: ["Singleplayer"], controls: controls("controller", true) })).toBe(true);
    expect(supportsController({ controls: controls("wheel", true) })).toBe(true);
    expect(supportsFlightstick({ controls: controls("flightstick", true) })).toBe(true);
  });

  it("a documented unsupported scheme overrides a loose feature tag, the explicit flag still wins", () => {
    expect(supportsController({ tags: ["Joystick"], controls: controls("controller", false) })).toBe(false);
    expect(supportsController({ hasControllerSupport: false, controls: controls("controller", true) })).toBe(false);
  });
});

describe("supportsFlightstick", () => {
  it("detects flightstick and hotas support", () => {
    expect(supportsFlightstick({ features: ["Flightstick Support"] })).toBe(true);
    expect(supportsFlightstick({ tags: ["HOTAS"] })).toBe(true);
    expect(supportsFlightstick({ tags: ["Joystick"] })).toBe(true);
    expect(supportsFlightstick({ tags: ["Racing"] })).toBe(false);
  });
});
