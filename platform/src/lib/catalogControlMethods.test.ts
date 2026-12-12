import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
import { toGame } from "./catalog";

describe("catalog control method propagation", () => {
  for (const status of ["testing", "ready", "published"]) {
    it(`retains explicit support and documented schemes for ${status}`, () => {
      const controls = { schemes: [{ scheme: "controller", supported: true, bindings: [] }] };
      const game = toGame({ slug: "input-fixture", title: "Input fixture", status,
        hasControllerSupport: true, hasFlightstickSupport: false, controls });
      expect(game.hasControllerSupport).toBe(true);
      expect(game.hasFlightstickSupport).toBe(false);
      expect(game.controls).toEqual(controls);
      expect(toGame({ slug: "input-fixture", hasControllerSupport: null }).hasControllerSupport).toBeUndefined();
    });
  }
});
