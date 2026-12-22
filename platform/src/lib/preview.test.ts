import {afterEach, expect, it, vi} from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function config(preview: string, redesign: string | undefined, areas?: string) {
  vi.stubEnv("NEXT_PUBLIC_PLAYBOUND_PREVIEW", preview);
  vi.stubEnv("NEXT_PUBLIC_PLAYBOUND_REDESIGN", redesign);
  vi.stubEnv("NEXT_PUBLIC_PREVIEW_AREAS", areas);
  return import("./preview");
}

it("ships the same five areas as the release launcher by default", async () => {
  const rollout = await config("", undefined);
  expect(rollout.launcherScheme).toBe("playbound");
  expect(rollout.previewAreas).toEqual(["navigation", "catalog", "library", "party", "hosting"]);
});
it("keeps stable deep links when the redesign is enabled", async () => {
  const rollout = await config("", "1");
  expect(rollout.launcherScheme).toBe("playbound");
  expect(rollout.previewAreas).toEqual(["navigation", "catalog", "library", "party", "hosting"]);
});
it("does not opt into any redesign on rollback", async () => {
  const rollback = await config("", "0", "party");
  expect(rollback.launcherScheme).toBe("playbound");
  expect(rollback.inPreview("party")).toBe(false);
});
it("limits the separate protocol to the private preview", async () => {
  const local = await config("1", "", "library,party,invalid");
  expect(local.launcherScheme).toBe("playbound-preview");
  expect(local.previewAreas).toEqual(["library", "party"]);
});
