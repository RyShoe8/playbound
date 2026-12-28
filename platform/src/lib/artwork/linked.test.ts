import { afterEach, expect, it, vi } from "vitest";
import { type RecordLink, gameArtwork, editionArtwork, linkEvidence } from "./linked";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import records from "./links.json";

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
    expect("wide" in source || "poster" in source).toBe(true);
    for (const key of ["wide", "poster"] as const) {
      const image = source[key];
      if (!image) continue;
      const url = new URL(image.url);
      expect(url.protocol).toBe("https:");
      expect(url.username + url.password + url.search + url.hash + url.port).toBe("");
      expect(url.hostname).not.toContain("blob.vercel-storage.com");
      expect(image.width).toBeGreaterThanOrEqual(key === "wide" ? 1000 : 480);
      expect(image.height).toBeGreaterThanOrEqual(key === "wide" ? 600 : 700);
      if ("product" in source && source.source === "Steam")
        expect(url.pathname).toContain("/apps/" + source.product + "/");
    }
  }
});
