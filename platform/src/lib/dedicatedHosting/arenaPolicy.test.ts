import { expect, it } from "vitest";
import {
  canStart,
  inferRules,
  plans,
  projectGames,
  type Policy,
  type Rule,
} from "./arenaPolicy";
import { inspectRecipe } from "../gameHost/readiness";
import type { HostingTier } from "./tier";
const grant = {
  server: "server",
  key: "openra:base",
  tier: "basic",
  subscription: "abc",
};
const entry: Rule = {
  key: grant.key,
  minimum: "pro",
  availability: "available",
  limits: {},
};
const policy: Policy = { revision: "1", rules: [entry], grants: [grant] };
const tiers = plans.map(
  (key, i) =>
    ({
      key,
      regions: [{ key: "us-central" }],
      games: [
        {
          profileKey: grant.key,
          enabled: i > 0,
          newServerCreationEnabled: i > 0,
          existingServerStartEnabled: true,
          supportedRegions: ["us-central"],
          allowedMods: ["m"],
        },
      ],
    }) as HostingTier,
);
it("ignores ineffective starts on lower tiers while keeping regional and mod limits", () => {
  const result = inferRules(tiers);
  expect(result.conflicts).toEqual([]);
  expect(result.rules[0].minimum).toBe("pro");
  expect(result.rules[0].limits.pro?.allowedMods).toEqual(["m"]);
  expect(canStart({ ...policy, grants: [] }, grant)).toBe(false);
});
it("protects an individual existing server and never transfers its exception", () => {
  expect(canStart(policy, grant)).toBe(true);
  for (const field of ["server", "key", "subscription", "tier"])
    expect(canStart(policy, { ...grant, [field]: "other" })).toBe(false);
  expect(
    canStart(
      { ...policy, rules: [{ ...entry, availability: "disabled" }] },
      grant,
    ),
  ).toBe(false);
});
it.each(plans)("inherits only upward from %s", (minimum) => {
  const selected = { ...policy, rules: [{ ...entry, minimum }] };
  for (const [i, t] of tiers.entries()) {
    expect(
      projectGames(selected, t, new Set([grant.key]))[0]
        .newServerCreationEnabled,
    ).toBe(i >= plans.indexOf(minimum));
    expect(
      projectGames(selected, t, new Set())[0].newServerCreationEnabled,
    ).toBe(false);
    expect(
      projectGames(
        { ...policy, rules: [{ ...entry, minimum, availability: "existing" }] },
        t,
        new Set([grant.key]),
      )[0].newServerCreationEnabled,
    ).toBe(false);
  }
});
it("rejects stale version evidence and separates archived files from missing installs", () => {
  const h = {
    gameStatus: { test: { installed: true, ready: true, revision: "2" } },
    lastSpawnTest: { test: { at: "today", ok: true, revision: "1" } },
  };
  expect(inspectRecipe(h, "test").ready).toBe(false);
  h.lastSpawnTest.test.revision = "2";
  expect(inspectRecipe(h, "test").verified).toBe(true);
  expect(inspectRecipe(h, "test", true).ready).toBe(false);
  expect(inspectRecipe(undefined, "test").ready).toBe(false);
  expect(
    inspectRecipe(
      {
        gameStatus: {
          test: { ready: true, installed: false, storage: "rogly" },
        },
      },
      "test",
    ),
  ).toMatchObject({ ready: true, verified: false });
  h.gameStatus.test.ready = false;
  expect(inspectRecipe(h, "test").verified).toBe(false);
});
