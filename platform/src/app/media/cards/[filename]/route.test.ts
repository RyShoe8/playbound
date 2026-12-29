import { createHash } from "node:crypto";
import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";
import { cardSource, launcherArt } from "@/lib/artwork/card";
import sources from "@/lib/artwork/cards.json";
import gallery from "@/lib/artwork/galleryFiles.json";
import links from "@/lib/artwork/links.json";
import scenes from "@/lib/artwork/scenes.json";
import { GET } from "./route";

const [id, url] = Object.entries(sources)[0];
const filename = id + ".webp";
function read(file = filename, query = "") {
  return GET(new Request("https://playbound.club/media/cards/" + file + query),
    { params: Promise.resolve({ filename: file }) });
}

afterEach(() => vi.unstubAllGlobals());

it("binds reviewed landscapes to the same fixed path on web and launcher", () => {
  const reviewed = new Set([...Object.values(links), ...Object.values(scenes)]
    .flatMap(entry => "wide" in entry ? [entry.wide.url] : []));
  for (const [key, wide] of Object.entries(sources)) {
    expect(reviewed.has(wide)).toBe(true);
    expect(key).toBe(createHash("sha256").update(wide).digest("hex").slice(0, 20));
    expect(wide).toMatch(/^https:\/\/[a-z0-9.-]+\/[^?#]+$/);
    expect(cardSource(wide)).toBe("/media/cards/" + key + ".webp");
    expect(launcherArt({ wide })).toMatchObject({ wide, cardThumbnail: false, cardPath: cardSource(wide) });
    expect(cardSource(wide + "?different")).toBeUndefined();
    expect(launcherArt({ wide: wide + "?different", cardPath: cardSource(wide) })?.cardPath).toBeUndefined();
  }
});

it("binds the full and small sizes to the same reviewed gallery original", async () => {
  for (const [key, source] of Object.entries(gallery)) {
    expect(key).toBe(createHash("sha256").update(source).digest("hex").slice(0, 20));
    expect(source).toMatch(/^https:\/\/(?:sc2\.sourceforge\.net\/screenshots|privateer\.sourceforge\.net\/images|www\.thiefguild\.com\/media\/uploads)\/[a-zA-Z0-9./_-]+$/);
    expect(Object.hasOwn(sources, key)).toBe(false);
    const wide = "https://playbound.club/media/cards/" + key + ".full.webp";
    expect(cardSource(wide)).toBe("/media/cards/" + key + ".webp");
    expect(launcherArt({ wide })?.cardPath).toBe(cardSource(wide));
  }
  const [key, source] = Object.entries(gallery)[0];
  const bytes = await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#244255" } })
    .png().toBuffer();
  const fetch = vi.fn(async () => new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/png" } }));
  vi.stubGlobal("fetch", fetch);
  for (const [suffix, width] of [[".full.webp", 1280], [".webp", 640]] as const) {
    const response = await read(key + suffix);
    expect(fetch).toHaveBeenLastCalledWith(source, expect.objectContaining({ redirect: "error" }));
    expect((await sharp(await response.arrayBuffer()).metadata()).width).toBe(width);
  }
  expect((await read(id + ".full.webp")).status).toBe(404);
});

it("rejects unknown filenames and query strings before fetching", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await read("other.webp")).status).toBe(404);
  expect((await read(filename, "?url=other")).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it("resizes only the approved image and returns a cacheable WebP", async () => {
  const bytes = await sharp({ create: { width: 1024, height: 576, channels: 3, background: "#253445" } })
    .png().toBuffer();
  const fetch = vi.fn().mockResolvedValue(new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/png" } }));
  vi.stubGlobal("fetch", fetch);
  const response = await read();
  expect(fetch).toHaveBeenCalledWith(url, expect.objectContaining({ redirect: "error" }));
  expect(response.headers.get("cache-control")).toContain("s-maxage=");
  expect(await sharp(await response.arrayBuffer()).metadata()).toMatchObject({ width: 640, height: 360, format: "webp" });
});

it("does not cache failures, oversized bodies, or mislabeled markup", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response(new Uint8Array(8388609), { headers: { "Content-Type": "image/png" } }))
    .mockResolvedValueOnce(new Response("<svg width='20' height='20'></svg>", { headers: { "Content-Type": "image/png" } }));
  vi.stubGlobal("fetch", fetch);
  for (let i = 0; i < 3; i++) {
    const response = await read();
    expect(response.status).toBe(502);
    expect(response.headers.get("cache-control")).toBe("no-store");
  }
});
