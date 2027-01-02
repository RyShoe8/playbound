import { expect, it } from "vitest";
import { inspectRecipe } from "../gameHost/readiness";
import { pendingGameRequirement } from "../dedicatedHosting/pendingGames";
import { serverIntegrationDetail, unstagedIntegration } from "./serverIntegrationDetail";

const slug = "dont-starve-together";

it("only shows the private check on the matching untested base recipe and keeps the remaining blocker", () => {
  const row = {name:"Base game", ready:false, verified:false, reason:"Verify client joins",
    key:"srb2:base", recipe:"srb2", testLabel:"No startup result on this host"};
  expect(serverIntegrationDetail([row])).toMatch(/0\/6 and 0\/10 simultaneously.*Verify client joins.*No customer host result/);
  expect(serverIntegrationDetail([{...row, key:"nazi-zombies-portable:base", recipe:"nazi-zombies-portable"}])).toContain("0/2 and 0/4");
  for (const patch of [{key:"srb2:custom"}, {recipe:"other"}, {testLabel:"Startup failed"}]) {
    expect(serverIntegrationDetail([{...row,...patch}])).not.toContain("Private test");
  }
  const reason = "Private Linux tests passed. Verify client joins.";
  expect(serverIntegrationDetail([{...row,reason}])).toBe("Base game · " + reason + " · " + row.testLabel);
  for (const testLabel of ["Current host check unavailable", "No separate edition startup result on this host"]) {
    expect(serverIntegrationDetail([{...row,testPassed:false,testLabel}])).toBe("Base game · Verify client joins · " + testLabel);
  }
});
it("supersedes only the old Warband note and keeps host failures visible", () => {
  const row = {name:"Base game", ready:false, verified:false, recipe:"mount-and-blade-warband",
    key:"mount-and-blade-warband:base", reason:"The free TaleWorlds 1.174 Windows server initialized logs under Wine but never opened its game port. Verify the Native module on Windows or resolve the Wine startup stall.",
    testLabel:"No startup result on this host"};
  expect(serverIntegrationDetail([row])).toContain("released UDP 7240");
  expect(serverIntegrationDetail([{...row,reason:"New package"}])).not.toContain("7240");
  expect(serverIntegrationDetail([{...row, testLabel:"Startup failed", testPassed:false}])).toContain("Startup test failed");
});

const check = (ok: boolean, error = "", revision = "current") => inspectRecipe({
  gameStatus: { [slug]: { installed: true, ready: true, revision: "current" } },
  lastSpawnTest: { [slug]: { ok, error, revision, at: "today" } },
}, slug);

it.each([
  ["Shared installation maintenance is queued or running; new starts are paused", "update"],
  ["Could not prepare server: A Klei cluster token is required at this server's private cluster_token.txt", "Klei"],
])("keeps blocked checks out of hosting without claiming a binary failed: %s", (error, action) => {
  const row = check(false, error);
  expect(row).toMatchObject({ready:false, verified:false, testPassed:null});
  expect(serverIntegrationDetail([{...row, name:"Base game"}])).toContain(action);
});

it("keeps real failures, avoids raw log text, and only lists affected variants", () => {
  const broken = { ...check(false, "server crashed"), name:"Base game" };
  const passed = { ...check(true), name:"Variant" };
  expect(broken.testPassed).toBe(false);
  expect(serverIntegrationDetail([broken, passed])).toBe("Base game · Startup test failed");
  expect(serverIntegrationDetail([passed])).toBe("Variant · Startup verified");
  expect(serverIntegrationDetail([{...check(true, "", "old"), name:"Base game"}, passed]))
    .toBe("Base game · Version changed · retest · Passed · version unconfirmed");
  expect(serverIntegrationDetail([{...passed, ready:false, verified:false, reason:"Port protection needed"}]))
    .toContain("Port protection needed");
});

it("lists a game with no server recipe as not offered only for its own recorded requirement", () => {
  for (const game of ["s-t-a-l-k-e-r-call-of-pripyat", "s-t-a-l-k-e-r-shadow-of-chernobyl"]) {
    const needed = pendingGameRequirement(game)!;
    const current = { status: "blocked" as const, detail: needed };
    expect(unstagedIntegration(current, needed)).toMatchObject({ status: "na", notOffered: needed });
    expect(unstagedIntegration({ ...current, detail: "Server inventory unavailable" }, needed)).toBeUndefined();
    expect(unstagedIntegration({ ...current, status: "live" }, needed)).toBeUndefined();
    expect(unstagedIntegration(current, null)).toBeUndefined();
  }
});
