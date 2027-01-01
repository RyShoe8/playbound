import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { additionalStill, editionShowcase } from "./editionShowcase";
import { launcherArt } from "./card";
import { eligibleShots } from "./selection";
import records from "./editionShowcases.json";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import { projectEditionArtwork } from "./linked";
import { mediaRows } from "../integrations/media";

it("honors a custom landscape, preserves the card and distinguishes PlayBound lettering", () => {
  const [build, row] = Object.entries(records).find(([, r]) =>
    "wordmark" in r && "source" in r && !r.original.length && !!r.product && !!r.cover)!;
  const [gameSlug, slug] = build.split("/");
  const game = { slug: gameSlug, status: "published" } as Game;
  const edition = { id: row.id, slug, gameSlug, name: row.title, status: "active", visibility: "public",
    branding: { heroImage: row.cover, screenshots: [] as string[] }, links: { website: row.product } } as Edition;
  const projected = projectEditionArtwork(game, edition);
  expect(projected.linkedArt?.showcase?.image).toBe(row.image);
  expect(projected.branding.screenshots).toEqual([row.image]);
  expect(edition.branding.screenshots).toEqual([]);
  expect(projectEditionArtwork(game, projected)).toEqual(projected);
  const media = mediaRows(game, [projected])[1];
  expect(media.wordmark).toBeTruthy();
  expect(media.card).not.toEqual(media.wordmark);
  expect(media.gaps).not.toContain("screenshots");
  expect(media.gaps).not.toContain("logo");
  expect(projectEditionArtwork(game, { ...edition, virtual: true }).linkedArt?.showcase).toBeUndefined();
  expect(projectEditionArtwork(game, { ...edition, visibility: "hidden" }).branding).toBe(edition.branding);

  const [gallery, choice] = Object.entries(records).find(([, r]) =>
    "index" in r && r.index === 0 && !("reference" in r) && !!r.product)!;
  const [parent, child] = gallery.split("/");
  const wide = "/games/custom/choice.jpg";
  const custom = projectEditionArtwork({ ...game, slug: parent }, { ...edition,
    gameSlug: parent, slug: child, name: choice.title, id: choice.id, links: { website: choice.product },
    branding: { heroImage: choice.cover, screenshots: [choice.image, wide] },
    mediaLayout: { build: gallery, title: choice.title, product: choice.product, cover: choice.cover, manual: true, wide },
  });
  expect(custom.linkedArt?.showcase?.landscape).toBe(wide);
});

it.each(Object.entries(records))("binds the showcase to the selected release and source: %s", (build, row) => {
  const ctx = { status: "active", visibility: "public", id: row.id };
  const src = { title: row.title, build, product: row.product, cover: row.cover,
    shots: "original" in row ? row.original.slice() : [] as string[] };
  const parent: string[] = [];
  const reference = "reference" in row;
  if ("index" in row) (reference ? parent : src.shots)[row.index] = row.image;
  const added = additionalStill(src, ctx);
  const current = added ?? src;
  if ("original" in row) {
    expect(current.shots).toEqual([...row.original, row.image]);
    expect(eligibleShots(current)).toContain(row.image);
    expect(src.shots).toEqual(row.original);
    expect(new URL(row.source).protocol).toBe("https:");
    if ("author" in row) {
      expect(row.author.trim()).not.toBe("");
      const id = new URL(row.source).searchParams.get("v");
      expect(id).toMatch(/^[\w-]{11}$/);
      expect(row.image.startsWith("https://i.ytimg.com/vi/" + id + "/")).toBe(true);
    }
  } else {
    expect(added).toBeUndefined();
  }
  expect(additionalStill(current, ctx)).toBeUndefined();
  const scene = editionShowcase(current, ctx, parent);
  expect(scene?.image).toBe(row.image);
  expect(!!scene?.reference).toBe(reference);
  if ("wordmark" in row) {
    expect(row.wordmark).toMatch(/^[a-z0-9-]+\.svg$/);
    const svg = readFileSync("public/media/wordmarks/" + row.wordmark, "utf8");
    expect(svg).toContain("<path");
    expect(svg).not.toMatch(/<script|href=|<image|<foreignObject|\bon\w+=/i);
    expect(launcherArt({ showcase: scene })?.showcase?.wordmark).toBe("https://playbound.club/media/wordmarks/" + row.wordmark);
    expect(editionShowcase({ ...current, logo: "/curated.png" }, ctx, parent)?.wordmark).toBeUndefined();
  }
  for (const change of [{ title: "Renamed" }, { product: "other" }, { cover: "/new.webp" }, { shots: ["/new.webp"] }]) {
    expect(editionShowcase({ ...current, ...change }, ctx, parent)).toBeUndefined();
    expect(additionalStill({ ...src, ...change }, ctx)).toBeUndefined();
  }
  for (const change of [{ status: "archived" }, { visibility: "hidden" }, { id: "different" }]) {
    expect(editionShowcase(current, { ...ctx, ...change }, parent)).toBeUndefined();
    expect(additionalStill(src, { ...ctx, ...change })).toBeUndefined();
  }
});
