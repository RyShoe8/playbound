import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
import { toGame } from "./catalog";

const recipe = { kind: "external", enabled: true, url: "https://www.gog.com/", knownExePaths: [] };
const read = (slug: string, overrides = {}) =>
  toGame({ slug, title: slug, launcherInstall: { ...recipe, ...overrides } }).launcherInstall;

describe("store detection on external catalog records", () => {
  it.each([
    ["thief-gold", "THIEF.EXE"],
    ["star-wars-knights-of-the-old-republic", "swkotor.exe"],
    ["star-wars-knights-of-the-old-republic-ii-the-sith-lords", "swkotor2.exe"],
  ])("recovers %s executable hints without changing the store", (slug, name) => {
    expect(read(slug)).toMatchObject({ url: recipe.url, knownExePaths: [name] });
    expect(read(slug, { knownExePaths: ["custom.exe"] })?.knownExePaths).toEqual(["custom.exe"]);
  });
  it.each([["ballisticng", "473770"], ["barotrauma", "602960"], ["factorio", "427520"], ["necesse", "1169040"]])(
    "adds the %s client manifest without changing the destination", (slug, steamAppId) => {
      expect(read(slug)).toMatchObject({ steamAppId, url: recipe.url });
      expect(read(slug, { steamAppId: "77" })?.steamAppId).toBe("77");
    });
  it("never borrows a PC app ID for mobile", () => {
    expect(read("warframe-mobile")?.steamAppId).toBeFalsy();
  });
});
