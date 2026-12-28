import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { OPTIMIZED_IMAGE_HOSTS, canOptimizeImage } from "@/lib/imageHosts";

const configured = (nextConfig.images?.remotePatterns ?? [])
  .map((p) => (typeof p === "string" ? p : p.hostname))
  .filter((h): h is string => typeof h === "string" && h.length > 0);

describe("optimizable image hosts", () => {
  it("is exactly next.config's images.remotePatterns", () => {
    // CoverImage cannot import next.config, so the list is mirrored. A host
    // missing here is silently served at full size; a host missing there is
    // rejected by the optimizer and renders a blank card.
    expect([...OPTIMIZED_IMAGE_HOSTS].sort()).toEqual([...configured].sort());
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
