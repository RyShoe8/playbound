import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next-auth/jwt", () => ({ getToken: vi.fn() }));
vi.mock("@/lib/catalogRouteGuard", async (original) => ({
  ...await original<typeof import("@/lib/catalogRouteGuard")>(),
  syntheticOfficialRedirect: vi.fn(),
  missingCatalogDocument: vi.fn(),
}));
import { syntheticOfficialRedirect, missingCatalogDocument } from "@/lib/catalogRouteGuard";
import { middleware } from "./middleware";
import { getToken } from "next-auth/jwt";

beforeEach(() => {
  vi.mocked(syntheticOfficialRedirect).mockReset().mockResolvedValue(null);
  vi.mocked(missingCatalogDocument).mockReset().mockResolvedValue(false);
});

describe("catalog HTTP responses before page streaming", () => {
  it.each(["GET", "HEAD"])("returns a real 308 for %s and keeps the requested tab", async (method) => {
    vi.mocked(syntheticOfficialRedirect).mockResolvedValue("/games/openra");
    const response = await middleware(new NextRequest("https://playbound.club/games/openra/editions/official?tab=install", { method }));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://playbound.club/games/openra?tab=install");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(missingCatalogDocument).not.toHaveBeenCalled();
  });
  it("preserves a stored Official and a named community edition", async () => {
    expect((await middleware(new NextRequest("https://playbound.club/games/real/editions/official"))).status).toBe(200);
    expect((await middleware(new NextRequest("https://playbound.club/games/openra/editions/combined-arms"))).status).toBe(200);
    expect(syntheticOfficialRedirect).toHaveBeenCalledTimes(1);
  });
  it("leaves RSC navigation to the page redirect", async () => {
    const response = await middleware(new NextRequest("https://playbound.club/games/openra/editions/official", { headers: { rsc: "1" } }));
    expect(response.status).toBe(200);
    expect(syntheticOfficialRedirect).not.toHaveBeenCalled();
  });
  it("leaves signed-in access to hidden stored editions to the page authorization", async () => {
    vi.mocked(getToken).mockResolvedValue({ needsUsername: false });
    const response = await middleware(new NextRequest("https://playbound.club/games/openra/editions/official", { headers: { cookie: "next-auth.session-token=test-session" } }));
    expect(response.status).toBe(200);
    expect(syntheticOfficialRedirect).not.toHaveBeenCalled();
  });
});
