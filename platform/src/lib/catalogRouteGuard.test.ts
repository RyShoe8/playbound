import { describe, expect, it, vi } from "vitest";
import { catalogDocumentPath, createCatalogRouteGuard } from "./catalogRouteGuard";

const json = (value: unknown, status = 200) => Promise.resolve(Response.json(value, { status }));
describe("catalog status before streaming", () => {
  it("only handles catalog document roots, not APIs, edition pages or RSC paths", () => {
    expect(catalogDocumentPath("/games/openra/")).toBe("/games/openra");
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
