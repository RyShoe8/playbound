import { afterEach, expect, it, vi } from "vitest";
import { type RecordLink, gameArtwork, editionArtwork, linkEvidence } from "./linked";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import records from "./links.json";
import choices from "./gallery.json";

afterEach(() => vi.unstubAllEnvs());
const game = {
  slug: "supertuxkart",
  status: "published",
  title: "SuperTuxKart",
  coverImage: "/games/supertuxkart/shot-1786820105718.webp",
} as Game;
it("uses the exact project rather than a mismatched Steam app and retires changed references", () => {
  vi.stubEnv("PLAYBOUND_WIDE_ART", "1");
  const art = gameArtwork(game);
  expect(art?.wide).toMatch(/^https:\/\/supertuxkart.net\//);
  expect(gameArtwork({ ...game, coverImage: "/replacement.jpg" })).toBeUndefined();
  expect(gameArtwork({ ...game, status: "testing" })).toBeUndefined();
  expect(gameArtwork({ ...game, title: "Different game" })).toBeUndefined();
  vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
  expect(gameArtwork(game)).toBeUndefined();
});
it("requires the exact edition and keeps alternate art independent of the base", () => {
  const entry = records["alien-swarm/alien-swarm-reactive-drop"];
  const parent = { ...game, slug: "alien-swarm", linkedArt: { wide: "https://example.com/base.jpg" } };
  const edition = {
    id: entry.editionId,
    name: entry.title,
    slug: "alien-swarm-reactive-drop",
    gameSlug: parent.slug,
    status: "active",
    visibility: "public",
    branding: { heroImage: entry.coverPath + "?t=123" },
  } as Edition;
  const art = editionArtwork(parent, edition);
  expect(art?.wide).toContain("/563560/");
  expect(linkEvidence(parent.slug, edition.slug, art)?.source).toBe("Steam");
  expect(editionArtwork(parent, { ...edition, visibility: "hidden" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, id: "another" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, slug: "conversion" })).toBeUndefined();
  expect(
    editionArtwork(parent, {
      ...edition,
      slug: "official",
      branding: { ...edition.branding, heroImage: parent.coverImage },
    }),
  ).toBe(parent.linkedArt);
});
it("ships measured HTTPS links without storage credentials, Blob copies or image bytes", () => {
  for (const [slug, source] of Object.entries<RecordLink>(records)) {
    expect(slug.includes("/")).toBe("editionId" in source);
    expect(source.wide != null || source.poster != null || source.logo != null).toBe(true);
    for (const key of ["wide", "poster", "logo"] as const) {
      const image = source[key];
      if (!image) continue;
      const url = new URL(image.url);
      expect(url.protocol).toBe("https:");
      expect(url.username + url.password + url.search + url.hash + url.port).toBe("");
      expect(url.hostname).not.toContain("blob.vercel-storage.com");
      expect(image.width).toBeGreaterThanOrEqual(key === "wide" ? 1000 : 480);
      expect(image.height).toBeGreaterThanOrEqual(key === "wide" ? 600 : key === "logo" ? 160 : 700);
      if ("product" in source && source.source === "Steam")
        expect(url.pathname).toContain("/apps/" + source.product + "/");
    }
  }
});

it.each(["descent/dxx-rebirth", "openra/crystallized-nexus"] as const)("uses only the reviewed project art for %s", key => {
  const [gameSlug, slug] = key.split("/");
  const row: RecordLink = records[key];
  const parent = { ...game, slug: gameSlug, coverImage: row.coverPath };
  const edition = { slug, gameSlug, id: row.editionId, name: row.title, status: "active", visibility: "public", branding: {} } as Edition;
  const art = editionArtwork(parent, edition);
  if (row.logo) expect(art).toEqual({ logo: row.logo.url });
  else expect(art).toEqual({ wide: row.wide?.url });
  expect(linkEvidence(gameSlug, slug, art)?.source).toBe("Project");
  expect(linkEvidence(gameSlug, slug, { logo: "https://example.com" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, branding: { heroImage: "/custom.webp" } })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, id: "replacement" })).toBeUndefined();
});

it("uses gallery artwork only while the editor keeps that exact screenshot in place", () => {
  for (const [key, row] of Object.entries(choices)) {
    expect(Object.hasOwn(records, key)).toBe(false);
    const [slug, editionSlug] = key.split("/");
    const url = new URL(row.wide.url);
    expect(url.protocol).toBe("https:");
    expect(url.search + url.hash + url.port + url.username + url.password).toBe("");
    expect(row.wide.width).toBeGreaterThanOrEqual(1200);
    expect(row.wide.height).toBeGreaterThanOrEqual(700);
    const base = { ...game, slug, title: row.title, coverImage: row.coverPath };
    const read = (value?: string) => {
      const screenshots = Array<string>(row.index).fill("/other.webp");
      if (value) screenshots.push(value);
      if (!editionSlug) return gameArtwork({ ...base, screenshots });
      if (!("editionId" in row)) throw Error(key);
      return editionArtwork(base, {
        id: row.editionId, name: row.title, slug: editionSlug, gameSlug: slug,
        status: "active", visibility: "public", branding: { screenshots },
      } as Edition);
    };
    const art = read(row.wide.url);
    expect(art).toEqual({ wide: row.wide.url });
    expect(linkEvidence(slug, editionSlug, art)?.wide).toEqual(row.wide);
    if (url.hostname === "playbound.club") expect(read(url.pathname)).toEqual(art);
    expect(read("https://different.example" + url.pathname)).toBeUndefined();
    expect(read(row.wide.url + "?v=2")).toBeUndefined();
    expect(read()).toBeUndefined();
  }
});

it("keeps the trilogy and the remake separate and retires either when its cover changes", () => {
  const slug = "earth-2140-trilogy";
  const base = records[slug];
  const gameRow = { ...game, slug, title: base.title, coverImage: base.coverPath };
  expect(gameArtwork(gameRow)).toEqual({ wide: base.wide.url });
  expect(base.product).toBe("earth_2140_trilogy");
  const build = records["earth-2140-trilogy/opene2140"];
  const edition = {
    id: build.editionId, name: build.title, gameSlug: slug, slug: "opene2140",
    status: "active", visibility: "public", branding: {},
  } as Edition;
  expect(editionArtwork(gameRow, edition)).toEqual({ wide: build.wide.url, logo: build.logo.url });
  expect(editionArtwork(gameRow, { ...edition, id: "other" })).toBeUndefined();
  const changed = { ...gameRow, coverImage: "/revised.webp" };
  expect(gameArtwork(changed)).toBeUndefined();
  expect(editionArtwork(changed, edition)).toBeUndefined();
});

it("rejects an otherwise identical game when the catalog points to a different Steam product", () => {
  const row = records["hollow-knight"];
  const base = { ...game, slug: "hollow-knight", title: row.title, coverImage: row.coverPath };
  expect(gameArtwork({ ...base, steamAppId: row.product })?.wide).toBe(row.wide.url);
  expect(gameArtwork({ ...base, steamAppId: "240" })).toBeUndefined();
});
