import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WelcomeStart } from "./welcomeAnimation";

const heading = (count = 2) => {
  const animations = Array.from({ length: count }, () => ({ startTime: 900 as number | null }));
  return { animations, element: { getAnimations: () => animations } as unknown as HTMLElement };
};
const landed = (start?: WelcomeStart) => vi.stubGlobal("window", { __pbWelcome: start });

describe("home greeting animation", () => {
  // Every test is a fresh page load.
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("continues from the first copy when React replaces it", async () => {
    const { continueWelcome } = await import("./welcomeAnimation");
    landed({ heading: {} as Element, time: 400 });
    const next = heading();
    continueWelcome(next.element);
    expect(next.animations.map(a => a.startTime)).toEqual([400, 400]);
  });

  it("leaves a hydrated greeting alone", async () => {
    const { continueWelcome } = await import("./welcomeAnimation");
    const same = heading();
    landed({ heading: same.element, time: 400 });
    continueWelcome(same.element);
    expect(same.animations[0].startTime).toBe(900);
  });

  it("plays normally on later visits to Home and after landing elsewhere", async () => {
    const { continueWelcome } = await import("./welcomeAnimation");
    landed();
    const first = heading();
    continueWelcome(first.element);
    landed({ heading: first.element, time: 400 });
    const second = heading();
    continueWelcome(second.element);
    expect(first.animations[0].startTime).toBe(900);
    expect(second.animations[0].startTime).toBe(900);
  });
});
