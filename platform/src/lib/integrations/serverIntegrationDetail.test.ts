import { expect, it } from "vitest";
import { inspectRecipe } from "../gameHost/readiness";
import { serverIntegrationDetail } from "./serverIntegrationDetail";

const slug = "dont-starve-together";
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
