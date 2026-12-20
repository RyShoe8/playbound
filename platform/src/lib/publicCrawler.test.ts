import { expect, it, vi } from "vitest";
import { AI_CRAWLERS } from "./crawlerAgents";
import robots from "@/app/robots";

vi.mock("./site", () => ({ IS_PRODUCTION: true, SITE_URL: "https://playbound.club" }));

it("keeps every public crawler on the same policy including OG cards and restricted APIs", () => {
  const policy = robots();
  const rules = [policy.rules].flat();
  expect(rules.map(rule => rule.userAgent)).toEqual(["*", ...AI_CRAWLERS]);
  for (const rule of rules) {
    expect(rule.allow).toEqual(["/", "/api/public/", "/api/og?", "/api/og$"]);
    expect(rule.disallow).toEqual(expect.arrayContaining(["/api/", "/admin", "/library", "/profile"]));
    expect(rule.disallow).not.toContain("/hosting");
    expect(rule.disallow).not.toContain("/games");
  }
});
