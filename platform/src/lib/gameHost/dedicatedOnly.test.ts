import * as agent from "../../../game-host/recipes.js";
import { describe, expect, it } from "vitest";
import { DEDICATED_ONLY_GAMES, HOSTABLE_GAMES } from "./catalog";
import { PLAYER_LIMIT_RECIPES } from "@/lib/communityHosting/reconcile";
import { hostableProfileStubs } from "@/lib/dedicatedHosting/hostableProfiles";

const { recipes } = agent as { recipes: Record<string, {portStart: number; portEnd: number}> };

describe("paid-plan-only games", () => {
  const slugs = Object.keys(DEDICATED_ONLY_GAMES);

  it("never appear in the lists that switch on free or party hosting", () => {
    for (const slug of slugs) expect(HOSTABLE_GAMES[slug], `${slug} must not be hostable everywhere`).toBeUndefined();
  });

  it("have a host recipe and an enforced slot cap", () => {
    for (const slug of slugs) {
      expect(recipes[slug], `${slug} recipe`).toBeDefined();
      expect(PLAYER_LIMIT_RECIPES.has(slug), `${slug} slot cap`).toBe(true);
    }
  });

  it("use the same ports as the host recipe", () => {
    for (const slug of slugs) {
      expect(DEDICATED_ONLY_GAMES[slug].defaultPort, slug).toBe(recipes[slug].portStart);
      expect(DEDICATED_ONLY_GAMES[slug].portEnd, slug).toBe(recipes[slug].portEnd);
    }
  });

  it("show up in the tier's admin list", () => {
    const keys = hostableProfileStubs([], []).map((s) => s.key);
    for (const slug of slugs.filter(s => !["rimworld-together", "open-fortress", "battlefield-1943-reborn", "quake-ii-original"].includes(s))) expect(keys).toContain(`${slug}:base`);
    expect(hostableProfileStubs([], [{gameSlug:"rimworld",slug:"rimworld-together"}]).map(s=>s.key)).toContain("rimworld:rimworld-together");
    expect(hostableProfileStubs([], [{gameSlug:"quake-ii-enhanced",slug:"original"}]).map(s=>s.key)).toContain("quake-ii-enhanced:original");
    expect(keys).not.toContain("rimworld:base");
    expect(keys).not.toContain("battlefield-1943:base");
    expect(hostableProfileStubs([], [{gameSlug:"battlefield-1943",slug:"reborn"}]).map(s=>s.key)).toContain("battlefield-1943:reborn");
  });
});
