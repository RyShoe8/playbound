import { afterEach, describe, expect, it, vi } from "vitest";
import { howToSchema } from "@/components/JsonLd";
import type { Game } from "@/lib/data/types";
import { guidePublished, guideHref } from "./guides";

const game = {
  slug: "example", title: "Example", status: "published", launchMethods: ["install"],
  installSteps: ["Download", "Install", "Launch"].map(text => ({ platform: "all", text })),
  controls: { schemes: [{ scheme: "keyboard", supported: true, verified: true,
    bindings: ["W", "A", "S", "D"].map(input => ({ input, action: "Move" })) }] },
} as Game;

describe("reviewed guides", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("preserves the hub destinations unless reviewers select the exact topic", () => {
    vi.stubEnv("PLAYBOUND_REVIEWED_GUIDES", "example/install, other/controls");
    expect(guideHref(game, "install")).toBe("/games/example/install");
    expect(guideHref(game, "controls")).toBe("/games/example?tab=controls");
    expect(guidePublished(game, "install", "*")).toBe(false);
  });
  it("withholds incomplete, inaccessible or broken install guides", () => {
    for (const candidate of [
      { ...game, installSteps: [] }, { ...game, status: "testing" },
      { ...game, launcherInstall: { versionCheckStatus: "broken" } },
      { ...game, launchMethods: ["browser"] },
    ]) expect(guidePublished(candidate as Game, "install", "example/install")).toBe(false);
  });
  it("requires supported bindings with evidence for a controls guide", () => {
    expect(guidePublished(game, "controls", "example/controls")).toBe(true);
    for (const patch of [{ verified: false }, { supported: false }, { bindings: [] }]) {
      const schemes = [{ ...game.controls!.schemes[0], ...patch }];
      expect(guidePublished({ ...game, controls: { schemes } }, "controls", "example/controls")).toBe(false);
    }
  });
  it("links HowTo steps to the actual task and never invents cost or time", () => {
    const data = howToSchema(game, game.installSteps!, { name: "Play together", path: "/play-with-friends/example" });
    expect(data).toMatchObject({ name: "Play together" });
    expect(data).not.toHaveProperty("estimatedCost");
    expect(data).not.toHaveProperty("totalTime");
    expect(JSON.stringify(data)).toContain("/play-with-friends/example#step-3");
  });
});
