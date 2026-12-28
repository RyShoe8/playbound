import { expect, it } from "vitest";
import type { Edition } from "./editionTypes";
import { hasLauncherDetail, isLauncherInstallable, launcherInstallMethod } from "./launcherEditionEligibility";
import { resolveInstallAction } from "./editionInstall";
import { editionNeedsBase } from "./editionInstalled";

const stored = { id: "stored", slug: "combined-arms", visibility: "public", installMethod: "playbound_installer" } as Edition;

it("sends X-COM 3D to its own itch.io page only on clients with store support", () => {
  const pageUrl = "https://kalelreturns89.itch.io/x-com-ufo-defense-3d";
  const edition = { ...stored, slug: "x-com-ufo-defense-3d", installMethod: "itch" as const, installConfig: { itch: { pageUrl } } };
  expect(isLauncherInstallable(edition, false)).toBe(false);
  expect(hasLauncherDetail(edition)).toBe(true);
  expect(launcherInstallMethod(edition, true)).toBe("manual");
  expect(resolveInstallAction(edition)).toMatchObject({ kind: "link", href: pageUrl, method: "itch" });
  for (const invalid of ["", "http://example.itch.io/game", "https://example.itch.io.other.com/game"]) {
    expect(isLauncherInstallable({ ...edition, installConfig: { itch: { pageUrl: invalid } } }, true)).toBe(false);
  }
});

it("routes a different-game installer to its own link ahead of a detectable GOG parent", () => {
  const url = "https://riseofhiigara.com/#install";
  const edition = { ...stored, gameSlug: "homeworld-remastered-collection", slug: "rise-of-hiigara",
    installMethod: "external_installer" as const, installConfig: { external_installer: { url, requiredGameSlug: "freelancer" } } };
  expect(editionNeedsBase(edition)).toBe(false);
  expect(launcherInstallMethod(edition, true)).toBe("manual");
  expect(launcherInstallMethod(edition, false)).toBe("external_installer");
  expect(resolveInstallAction(edition)).toMatchObject({ kind: "link", href: url, method: "external_installer" });
});

it("keeps a Workshop subscription separate from a detectable parent install", () => {
  const url = "https://steamcommunity.com/sharedfiles/filedetails/?id=2316343124";
  const edition = { ...stored, slug: "cold-war-rearmed-iii", installMethod: "external_installer" as const,
    installConfig: { external_installer: { url } } };
  expect(launcherInstallMethod(edition, true)).toBe("manual");
  expect(launcherInstallMethod(edition, false)).toBe("external_installer");
  expect(resolveInstallAction(edition)).toMatchObject({ kind: "link", href: url, method: "external_installer" });
  expect(launcherInstallMethod({ ...edition, installConfig: { external_installer: { url: "https://www.minecraft.net/download" } } }, true)).toBe("external_installer");
});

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
