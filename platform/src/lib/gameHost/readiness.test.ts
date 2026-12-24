import { describe, expect, it } from "vitest";
import { inspectRecipe, readyRecipes } from "./readiness";

function probe(error: string | null) {
  return {
    gameStatus: { demo: { installed: true, ready: true, revision: "v1" } },
    lastSpawnTest: { demo: { ok: !error, error, at: "2026-12-21", revision: "v1" } },
  };
}

describe("dedicated server startup evidence", () => {
  it("does not credit a base startup to an untested edition using the same executable", () => {
    const health = probe(null);
    expect(inspectRecipe(health, "demo").verified).toBe(true);
    expect(inspectRecipe(health, "demo", false, "base-only")).toMatchObject({
      testedAt: null, testPassed: null, testLabel: "No edition startup test", verified: false,
    });
  });

  it.each([
    ["Shared installation maintenance is queued or running; new starts are paused", "update"],
    ["Could not prepare dont-starve-together server directory: A Klei cluster token is required at this server's private cluster_token.txt", "Klei"],
  ])("distinguishes a blocked attempt from a failed launch (%s)", (error, reason) => {
    const health = probe(error);
    const state = inspectRecipe(health, "demo");
    expect(state).toMatchObject({ testPassed: null, testLabel: "Startup blocked", ready: false, verified: false });
    expect(state.reason).toContain(reason);
    expect(readyRecipes(health).size).toBe(0);
    expect(inspectRecipe(health, "demo", true).reason).toBe("VPS check unavailable");
  });

  it("keeps raw host errors private and requires matching startup evidence", () => {
    expect(inspectRecipe(probe("private failure details"), "demo")).toMatchObject({
      testPassed: false, reason: "Startup test failed", verified: false,
    });
    expect(inspectRecipe(probe(null), "demo")).toMatchObject({
      testPassed: true, testLabel: "Startup verified", verified: true,
    });
  });
});
