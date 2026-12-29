import { afterEach, describe, expect, it, vi } from "vitest";
import { activeLayout, applyLayout, eligibleShots, layoutFor, prepareLayout } from "./selection";
import { appendMedia, editionLayout, prepareMediaPatch } from "./intake";
import { collectMedia } from "./collect";
import { launcherArt } from "./card";
import { projectScreenshots } from "./readme";
import { mediaRows } from "../integrations/media";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";

const shot = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/123/ss_1234567890abcdef1234.1920x1080.jpg";
const cover = "https://example.org/cover.png";
const other = "/games/test/second.webp";
const src = { title: "Demo", product: "123", cover, shots: [shot, other] };

describe("Artwork in the normal game integration", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("allows an edition-only catalog wave to omit branding", () => {
    expect(editionLayout({ gameSlug: "demo", slug: "community", name: "Community" })).toBeUndefined();
  });
  it("uses an exact Steam screenshot only for the right product", () => {
    expect(prepareLayout(src)).toMatchObject({ wide: shot, manual: false });
    expect(prepareLayout({ ...src, product: "321" })).toBeUndefined();
    const incoming = { coverImage: shot };
    prepareMediaPatch({ title: "Other", steamAppId: "321" }, incoming);
    expect(incoming).toEqual({});
    expect(mediaRows({ title: "Other", slug: "other", steamAppId: "321", coverImage: shot } as Game, [])[0].coverIssue)
      .toContain("another Steam game");
    expect(prepareLayout({ ...src, shots: [shot.replace("steamstatic.com", "steamstatic.com.example")] })).toBeUndefined();
    expect(editionLayout({ name: "Alt", slug: "alt", branding: { screenshots: [shot] },
      links: { website: "https://store.steampowered.com/app/123" } })).toMatchObject({ build: "/alt", product: "123", wide: shot });
    const ed = { name: "Alt", slug: "alt", gameSlug: "demo", branding: { screenshots: [shot] },
      installConfig: { steam: { appId: "123" } } };
    const match = editionLayout(ed);
    expect(match).toMatchObject({ product: "123", build: "demo/alt" });
    expect(activeLayout(match, { title: "Alt", product: "321", build: "demo/alt", shots: [shot] })).toBeUndefined();
    expect(activeLayout(match, { title: "Alt", product: "123", build: "different/alt", shots: [shot] })).toBeUndefined();
    vi.stubEnv("PLAYBOUND_DRAFT_ART", "0");
    expect(prepareLayout(src)).toBeUndefined();
  });
  it("leaves a reviewed link alone unless a curator chooses a replacement", () => {
    expect(applyLayout({ wide: other }, src, prepareLayout(src))?.wide).toBe(other);
    const pick = layoutFor(src, shot, other);
    expect(applyLayout({ wide: other }, src, pick)).toMatchObject({ wide: shot, poster: other });
    expect(activeLayout(pick, { ...src, shots: [other] })).toMatchObject({ wide: undefined, poster: other });
    for (const change of [{ title: "Other" }, { cover: other }, { product: "987" }])
      expect(activeLayout(pick, { ...src, ...change })).toBeUndefined();
  });
  it("preserves a manual reset, cover, order and duplicate positions across reruns", () => {
    const game = { title: "Demo", steamAppId: "123", coverImage: cover, screenshots: [other, other],
      videos: [], mediaLayout: layoutFor(src) };
    const fields = { screenshots: [shot, other], coverImage: shot, videos: [] };
    prepareMediaPatch(game, fields);
    expect(fields).toEqual({ screenshots: [other, other, shot] });
    const again = { ...fields };
    prepareMediaPatch({ ...game, ...fields }, again);
    expect(again).toEqual({});
    expect(appendMedia([shot, other], [cover], 1)).toEqual([shot, other]);
  });
  it("excludes placeholders, cover duplicates and other games", () => {
    expect(eligibleShots({ ...src, shots: [cover, shot, shot, shot.replace("123/", "456/"),
      "javascript:alert(1)", "//bad", "/games/logo.png", "https://opengraph.githubassets.com/1/a/b"] })).toEqual([shot]);
  });
  it("recovers only project gameplay links without fetching any README image", () => {
    const doc = "![screen shot](art/match.png) ![logo](art/logo.png) ![gameplay](https://other.example/p.png)";
    expect(projectScreenshots("owner/repo", "main", doc)).toEqual(["https://raw.githubusercontent.com/owner/repo/main/art/match.png"]);
  });
  it("checks the resolved art for real editions, keeping virtual and archived rows out", () => {
    const game = { title: "Demo", slug: "demo", status: "published", coverImage: cover, linkedArt: { wide: shot } } as Game;
    const ed = { name: "Project", id: "123", slug: "project", gameSlug: "demo", status: "active",
      visibility: "public", branding: {}, linkedArt: { wide: shot, logo: other } } as Edition;
    const rows = mediaRows(game, [ed, { ...ed, virtual: true }, { ...ed, status: "archived" }]);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ shared: "Demo", gaps: ["screenshots", "video"] });
  });
  it("sends the actual site thumbnail capability and absolute local links", () => {
    expect(launcherArt({ wide: "https://media.moddb.com/images/mods/1/1/12/hero.jpg" })?.cardThumbnail).toBe(true);
    expect(launcherArt({ wide: cover })?.cardThumbnail).toBe(false);
    expect(launcherArt({ wide: other })?.wide).toBe("https://playbound.club" + other);
  });
  it("bounds refresh bursts on the same source", async () => {
    let active = 0, peak = 0;
    await Promise.all(Array.from({ length: 6 }, (_, i) => collectMedia({ key: "steam:" + i, load: async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return null;
    } })));
    expect(peak).toBe(2);
  });
  it("coalesces concurrent requests, skips unnecessary sources and retries failures", async () => {
    const complete = { coverImage: cover, screenshots: [shot, other, cover], videos: ["clip"] };
    const store = { key: "full", load: vi.fn(async () => complete) };
    const site = { key: "site", load: vi.fn(async () => { throw Error("timeout"); }) };
    await Promise.all([collectMedia(store, site), collectMedia(store, site)]);
    await collectMedia(store, site);
    expect(store.load).toHaveBeenCalledTimes(1);
    expect(site.load).not.toHaveBeenCalled();
    await collectMedia(undefined, site);
    await collectMedia(undefined, site);
    expect(site.load).toHaveBeenCalledTimes(2);
  });
});
