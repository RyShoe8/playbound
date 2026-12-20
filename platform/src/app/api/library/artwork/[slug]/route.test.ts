import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const request = () => GET(new Request("https://playbound.club/api/library/artwork/custom-steam-620"), {
  params: Promise.resolve({ slug: "custom-steam-620" }),
});

afterEach(() => vi.unstubAllGlobals());

it("uses the current Steam header for an app with hashed assets", async () => {
  const header = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/abc123/header.jpg?t=1";
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ 620: { data: { header_image: header } } })));
  expect((await request()).headers.get("location")).toBe(header);
});

it("ignores off-site and unrelated app images", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ 620: { data: {
    header_image: "https://steamstatic.com.example.org/store_item_assets/steam/apps/620/header.jpg",
    capsule_image: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/6200/header.jpg",
  } } })));
  expect((await request()).headers.get("location")).toBe("https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/620/header.jpg");
});

it("retains the alternate CDN when the Steam API is down", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
  expect((await request()).headers.get("location")).toContain("/620/header.jpg");
});
