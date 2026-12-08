import { describe, it, expect } from "vitest";
import { compareVersionLabels, memberVersionGaps, versionGap } from "./versionPreflight";

describe("party version preflight", () => {
  it("flags a member behind or ahead of the host", () => {
    expect(versionGap("1.2", "v1.3")).toEqual({ theirs: "1.2", host: "1.3", behind: true });
    expect(versionGap("14.1", "13.4")).toEqual({ theirs: "14.1", host: "13.4", behind: false });
  });

  it("stays quiet when versions match or say nothing", () => {
    expect(versionGap("v1.3", "1.3")).toBeNull();
    expect(versionGap("1.3", "1.3.0")).toBeNull();
    expect(versionGap("Latest release", "1.3")).toBeNull();
    expect(versionGap(null, "1.3")).toBeNull();
    expect(versionGap("", "")).toBeNull();
  });

  it("reports labels it cannot order without guessing a direction", () => {
    expect(versionGap("release-20250330", "1.5")).toEqual({ theirs: "release-20250330", host: "1.5", behind: null });
  });

  it("orders dotted versions by number", () => {
    expect(compareVersionLabels("0.2.12", "0.2.9")).toBe(1);
    expect(compareVersionLabels("1.0-beta", "1.0")).toBeNull();
  });

  it("does not collapse distinct prerelease or build identifiers", () => {
    expect(versionGap("1.0-beta", "1.0")).toEqual({ theirs: "1.0-beta", host: "1.0", behind: null });
    expect(versionGap("1.0+build1", "1.0+build2")).toEqual({ theirs: "1.0+build1", host: "1.0+build2", behind: null });
    expect(versionGap("v1.0-beta", "1.0-beta")).toBeNull();
  });

  it("checks the game build and each shared mod", () => {
    const gaps = memberVersionGaps({
      memberEditionVersion: "1.18.3",
      hostEditionVersion: "1.18.4",
      memberModVersions: new Map([["a", "2.0"], ["b", "1.0"], ["c", "3"]]),
      hostModVersions: new Map([["a", "2.0"], ["b", "1.1"]]),
      modSlugs: ["a", "b", "c"],
    });
    expect(gaps).toEqual([
      { kind: "edition", slug: null, theirs: "1.18.3", host: "1.18.4", behind: true },
      { kind: "mod", slug: "b", theirs: "1.0", host: "1.1", behind: true },
    ]);
  });
});
