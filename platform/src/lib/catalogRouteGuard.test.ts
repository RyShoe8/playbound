import { describe, expect, it, vi } from "vitest";
import { catalogDocumentPath, createCatalogRouteGuard, createOfficialEditionRedirectGuard, officialEditionBasePath } from "./catalogRouteGuard";

const json = (value: unknown, status = 200) => Promise.resolve(Response.json(value, { status }));
describe("catalog status before streaming", () => {
  it("only handles catalog document roots, not APIs, edition pages or RSC paths", () => {
    expect(catalogDocumentPath("/games/openra/")).toBe("/games/openra");
    // Mixed-case slugs must still reach the guard so they can 404.
    expect(catalogDocumentPath("/games/star-wars-galactic-battlegrounds-sagaSunday")).toBe("/games/star-wars-galactic-battlegrounds-sagaSunday");
    for (const path of ["/api/games/foo", "/mods", "/games/openra/editions/ra2", "/mods/x/discussion/y", "/games/%2F", "/games/../admin"]) expect(catalogDocumentPath(path)).toBeNull();
  });
  it("shares one inventory for existing pages", async () => {
    const fetcher = vi.fn(() => json({ version: 1, paths: ["/games/openra", "/mods/technic"] }));
    const check = createCatalogRouteGuard(fetcher);
    expect(await Promise.all([check("/games/openra", "https://example.com"), check("/mods/technic", "https://example.com")])).toEqual([false, false]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("confirms an absent page freshly and does not reject a new publication", async () => {
    const fetcher = vi.fn()
      .mockImplementationOnce(() => json({ version: 1, paths: [] }))
      .mockImplementationOnce(() => json({ version: 1, path: "/games/new", exists: true }))
      .mockImplementationOnce(() => json({ version: 1, path: "/mods/missing", exists: false }));
    const check = createCatalogRouteGuard(fetcher);
    expect(await check("/games/new", "https://example.com")).toBe(false);
    expect(await check("/mods/missing", "https://example.com")).toBe(true);
    expect(fetcher.mock.calls[1][1]).toMatchObject({ cache: "no-store", redirect: "error" });
  });
  it.each(["outage", "malformed", "confirmation failure", "wrong path"])("fails open on %s", async (scenario) => {
    const fetcher = vi.fn()
      .mockImplementationOnce(() => scenario === "outage" ? Promise.reject(new Error("Timeout")) : json(scenario === "malformed" ? { paths: [] } : { version: 1, paths: [] }))
      .mockImplementationOnce(() => scenario === "wrong path" ? json({ version: 1, path: "/games/other", exists: false }) : json({}, 503));
    expect(await createCatalogRouteGuard(fetcher)("/games/missing", "https://example.com")).toBe(false);
  });
});

describe("synthetic Official HTTP redirects", () => {
  const path = "/games/openra/editions/official";
  it("only considers the exact Official route", () => {
    expect(officialEditionBasePath(`${path}/`)).toBe("/games/openra");
    for (const value of ["/games/openra", "/games/openra/editions/combined-arms", `${path}/discussion`, "/games/%2F/editions/official"]) {
      expect(officialEditionBasePath(value)).toBeNull();
    }
  });
  it("confirms each request freshly and preserves a newly stored Official", async () => {
    const fetcher = vi.fn().mockImplementationOnce(() => json({ version: 1, path, redirectTo: "/games/openra" }))
      .mockImplementationOnce(() => json({ version: 1, path, redirectTo: null }));
    const check = createOfficialEditionRedirectGuard(fetcher);
    expect(await check(path, "https://example.com")).toBe("/games/openra");
    expect(await check(path, "https://example.com")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][1]).toMatchObject({ cache: "no-store", redirect: "error" });
  });
  it.each([
    { version: 1, path, redirectTo: "https://attacker.invalid" },
    { version: 1, path, redirectTo: "/games/another" },
    { version: 1, path: "/games/another/editions/official", redirectTo: "/games/openra" },
    { path, redirectTo: "/games/openra" },
  ])("rejects an unconfirmed or unrelated target", async (response) => {
    expect(await createOfficialEditionRedirectGuard(() => json(response))(path, "https://example.com")).toBeNull();
  });
  it("fails open on API failures and never fetches named editions", async () => {
    const fetcher = vi.fn(() => Promise.reject(new Error("Timeout")));
    const check = createOfficialEditionRedirectGuard(fetcher);
    expect(await check(path, "https://example.com")).toBeNull();
    expect(await check("/games/openra/editions/combined-arms", "https://example.com")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await createOfficialEditionRedirectGuard(() => json({}, 503))(path, "https://example.com")).toBeNull();
  });
});

it("checks reviewed topic eligibility directly and fails open during outages", async () => {
  const path = "/games/openra/saves";
  const fetcher = vi.fn().mockImplementationOnce(() => json({ version: 1, path, exists: false }))
    .mockImplementationOnce(() => json({}, 503));
  const check = createCatalogRouteGuard(fetcher);
  expect(await check(path + "/", "https://example.org")).toBe(true);
  expect(await check(path, "https://example.org")).toBe(false);
  expect(await check("/games/openra/install", "https://example.org")).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
