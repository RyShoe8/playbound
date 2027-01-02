import { expect, it } from "vitest";
import { launchFixesSchema } from "./launchFixes";

it("accepts a start script beside the program and a longer setup wait", () => {
  const fixes = { startScript: "launch_coop.vbs", installWaitMinutes: 240 };
  expect(launchFixesSchema.parse(fixes)).toEqual(fixes);
});

it.each(["../launch.vbs", "dir\\launch.vbs", "launch.bat", "-x.exe", ""])("refuses %j as a start script", startScript => {
  expect(launchFixesSchema.safeParse({ startScript }).success).toBe(false);
});

it.each([0, 1.5, 241])("refuses a setup wait of %s minutes", installWaitMinutes => {
  expect(launchFixesSchema.safeParse({ installWaitMinutes }).success).toBe(false);
});
