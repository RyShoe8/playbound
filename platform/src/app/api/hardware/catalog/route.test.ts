import { describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { hardwareForRatings } from "@/lib/hardware/hardwareForRatings";
import { listGames } from "@/lib/catalog";
import { listEditionsForGames } from "@/lib/editions";

vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: vi.fn(async () => "account") }));
vi.mock("@/lib/requestIncludesTesting", () => ({ requestIncludesTesting: async () => false }));
vi.mock("@/lib/hardware/hardwareForRatings", () => ({ hardwareForRatings: vi.fn(async () => ({
  osFamily: "windows", cpuTier: "high", gpuTier: "high", ramMB: 16384, storageMB: 20000,
})) }));
vi.mock("@/lib/catalog", () => ({ listGames: vi.fn(async () => [
  { slug: "one", hardwareRequirements: {
    min: { ramMB: 4096 }, recommended: { cpuTier: "mid", gpuTier: "mid", ramMB: 8192 },
  } },
  { slug: "two" },
]) }));
vi.mock("@/lib/editions", () => ({ listEditionsForGames: vi.fn(async () => new Map([["one", [
  { slug: "large", status: "active", visibility: "public", hardwareRequirements: { min: { storageMB: 50000 } } },
  { slug: "small", status: "active", visibility: "public" },
  { slug: "conversion", status: "active", visibility: "public", installMethod: "external_installer",
    installConfig: { external_installer: { requiredGameSlug: "two" } } },
  { slug: "private", status: "active", visibility: "hidden" },
]]])) }));

const request = (mode: string) => GET(new Request("https://playbound.club/api/hardware/catalog?mode=" + mode + "&deviceId=this-pc"));

describe("catalog PC ratings", () => {
  it("does not load the catalog without a synced profile", async () => {
    vi.mocked(getFriendsUserId).mockResolvedValueOnce(null);
    expect(await (await request("games")).json()).toEqual({ hasProfile: false });
    vi.mocked(hardwareForRatings).mockResolvedValueOnce(null);
    expect(await (await request("games")).json()).toEqual({ hasProfile: false });
    expect(listGames).not.toHaveBeenCalled();
  });

  it("returns only display ratings for the requested device, in one batch", async () => {
    const res = await request("games");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(hardwareForRatings).toHaveBeenCalledWith("account", "this-pc");
    expect(await res.json()).toEqual({ hasProfile: true, ratings: { one: "Absolute Overkill", two: "Need More Intel" } });
    expect(listEditionsForGames).not.toHaveBeenCalled();
  });

  it("inherits requirements only when the edition uses its listed base game", async () => {
    expect((await (await request("editions")).json()).ratings).toEqual({
      "one/editions/large": "Make Some Room",
      "one/editions/small": "Absolute Overkill",
      "one/editions/conversion": "Need More Intel",
    });
    expect(listEditionsForGames).toHaveBeenCalledTimes(1);
  });
});
