import { expect, it } from "vitest";
import type { Edition } from "./editionTypes";
import { hasLauncherDetail, isLauncherInstallable } from "./launcherEditionEligibility";

const stored = { id: "stored", slug: "combined-arms", visibility: "public", installMethod: "playbound_installer" } as Edition;

it("keeps base installs available without advertising an edition detail page", () => {
  for (const gameSlug of ["mega-man-unlimited", "arma-3", "star-wars-jedi-knight-ii"]) {
    const base = { ...stored, gameSlug, slug: "official", virtual: true };
    expect(isLauncherInstallable(base, true)).toBe(true);
    expect(hasLauncherDetail(base)).toBe(false);
    expect(hasLauncherDetail({ ...base, virtual: false })).toBe(false);
    expect(hasLauncherDetail({ ...stored, id: "virtual:" + gameSlug })).toBe(false);
  }
});

it("offers only visible, supported edition destinations without filtering real official clients", () => {
  expect(hasLauncherDetail(stored)).toBe(true);
  expect(hasLauncherDetail({ ...stored, slug: "java", type: "official" })).toBe(true);
  expect(hasLauncherDetail({ ...stored, slug: "default", type: "official" })).toBe(false);
  expect(hasLauncherDetail({ ...stored, status: "coming_soon" })).toBe(false);
  expect(hasLauncherDetail({ ...stored, visibility: "hidden" })).toBe(false);
  expect(hasLauncherDetail({ ...stored, installMethod: "steam" })).toBe(true);
  expect(isLauncherInstallable({ ...stored, installMethod: "steam" }, false)).toBe(false);
});
