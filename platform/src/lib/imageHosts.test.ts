import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { hasRemoteMatch, matchRemotePattern } from "next/dist/shared/lib/match-remote-pattern";
import { configSchema } from "next/dist/server/config-schema";
import catalogImagePaths from "./catalogImagePaths.json";
import links from "./artwork/links.json";
import scenes from "./artwork/scenes.json";
import { imageHosts, imageSubdomains, canOptimizeImage } from "@/lib/imageHosts";

const configured = nextConfig.images?.remotePatterns ?? [];
const original = [
  ...[...imageHosts].map(hostname => ({ protocol: "https" as const, hostname })),
  ...imageSubdomains.map(suffix => ({ protocol: "https" as const, hostname: "**." + suffix })),
  ...catalogImagePaths.map(rule => ({ protocol: "https" as const, ...rule })),
];

function check(url: URL, expected: boolean) {
  expect(hasRemoteMatch([], configured, url), "Next: " + url).toBe(expected);
  expect(canOptimizeImage(url.href), "Cover: " + url).toBe(expected);
}

describe("optimizable image hosts", () => {
  it("lets the library grid use every reviewed poster without falling back to the old cover", () => {
    const posters = new Set<string>();
    for (const entry of [...Object.values(links), ...Object.values(scenes)]) {
      if ("poster" in entry) posters.add(entry.poster.url);
    }
    for (const poster of posters) check(new URL(poster), true);
  });

  it("fits the installed Next image schema and its 50-pattern deployment limit", () => {
    expect(configured.length).toBeLessThanOrEqual(50);
    expect(configSchema.safeParse({ images: nextConfig.images }).success).toBe(true);
  });

  it("keeps exact hosts and subdomain families separate, even on lookalike domains", () => {
    for (const host of imageHosts) {
      check(new URL("https://" + host + "/cover.jpg?size=2"), true);
      check(new URL("https://extra." + host + "/cover.jpg"), false);
      check(new URL("https://" + host.replace(".", "x") + "/cover.jpg"), false);
    }
    for (const suffix of imageSubdomains) {
      check(new URL("https://a.b." + suffix + "/cover.jpg"), true);
      check(new URL("https://" + suffix + "/cover.jpg"), false);
      check(new URL("https://a." + suffix + ".example/cover.jpg"), false);
      check(new URL("http://a." + suffix + "/cover.jpg"), false);
    }
  });

  it("keeps each catalog path with its own host and rejects unrelated files", () => {
    const samples = catalogImagePaths.map(({ pathname }) =>
      pathname.replaceAll("**", "folder/art.jpg").replaceAll("*", "main"));
    for (const host of new Set(catalogImagePaths.map(rule => rule.hostname))) {
      for (const path of [...samples, "/unlisted.jpg", "/help-guide/cuesim/other.webp", "/images/news/2022-11/openage_terrain_chunks.png"]) {
        const url = new URL("https://" + host + path + "?size=2");
        check(url, original.some(rule => rule.hostname === host && matchRemotePattern(rule, url)));
      }
    }
  });

  it("optimizes the hosts the catalog's covers actually live on", () => {
    expect(canOptimizeImage("https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/games/x/cover.webp")).toBe(true);
    expect(canOptimizeImage("https://images.gog-statics.com/abc.jpg")).toBe(true);
    expect(canOptimizeImage("https://images-3.gog-statics.com/abc.jpg")).toBe(true);
    expect(canOptimizeImage("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/header.jpg")).toBe(true);
  });

  it("leaves unlisted hosts unoptimized so next/image does not reject them", () => {
    expect(canOptimizeImage("https://www.openhv.net/cover.png")).toBe(false);
    expect(canOptimizeImage("http://images.gog-statics.com/abc.jpg")).toBe(false);
    expect(canOptimizeImage("not a url")).toBe(true);
    expect(canOptimizeImage("")).toBe(false);
  });

  it("treats local assets as optimizable", () => {
    expect(canOptimizeImage("/games/openra/cover.webp")).toBe(true);
  });
});

it("limits optimized artwork to reviewed paths even on shared hosts", () => {
  expect(canOptimizeImage("https://images.igdb.com/igdb/image/upload/t_original/co2hqh.jpg")).toBe(true);
  expect(canOptimizeImage("https://github.com/user-attachments/assets/984bc926-10c5-4b91-a1ec-0dd9cb3817c9")).toBe(true);
  expect(canOptimizeImage("https://github.com/user-attachments/assets/other")).toBe(false);
  expect(canOptimizeImage("https://raw.githubusercontent.com/codenamecpp/carnage3d/main/screenshots/test.png")).toBe(true);
  expect(canOptimizeImage("https://raw.githubusercontent.com/other/repo/main/screenshots/test.png")).toBe(false);
});

it("limits publisher galleries to original images and the reviewed openage screenshot", () => {
  expect(canOptimizeImage("https://sc2.sourceforge.net/screenshots/melee3.png")).toBe(true);
  expect(canOptimizeImage("https://sc2.sourceforge.net/graphics/logo.jpg")).toBe(false);
  expect(canOptimizeImage("https://blog.openage.dev/images/news/2022-11/presenter_test_full.png")).toBe(true);
  expect(canOptimizeImage("https://img.itch.zone/aW1hZ2UvMjI0ODY4Mi8xMzMyNTY5MC5qcGc=/original/ech46B.jpg")).toBe(true);
  expect(canOptimizeImage("https://img.itch.zone/foo/other/bar.png")).toBe(false);
});

it("stays inside the remote pattern budget while resizing linked and Rogly artwork", () => {
  expect(configured.length).toBeLessThanOrEqual(50);
  for (const host of [
    "shared.fastly.steamstatic.com", "cdn.cloudflare.steamstatic.com", "shared.akamai.steamstatic.com",
    "images.gog-statics.com", "store.ubisoft.com", "cdn2.unrealengine.com",
  ]) expect(canOptimizeImage("https://"+host+"/hero.jpg")).toBe(true);
  expect(canOptimizeImage("https://playbound.club/media/artwork/image.webp")).toBe(true);
  expect(canOptimizeImage("https://playbound.club/api/me")).toBe(false);
  expect(canOptimizeImage("https://supertuxkart.net/assets/gallery/STK1.3_1.jpg")).toBe(true);
  expect(canOptimizeImage("https://supertuxkart.net/unrelated.png")).toBe(false);
});
