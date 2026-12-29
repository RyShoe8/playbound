import { afterEach, expect, it, vi } from "vitest";
import { type RecordLink, type Scene, gameArtwork, editionArtwork, projectEditionArtwork, projectGameArtwork, linkEvidence } from "./linked";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import galleryFiles from "./galleryFiles.json";
import records from "./links.json";
import choices from "./gallery.json";
import reviewedScenes from "./scenes.json";

afterEach(() => vi.unstubAllEnvs());

function expectedRepairOrigin(original: string, replacement: string) {
  // ContentDB stores these assets on its CDN. Only the very same upload
  // without the accidental second extension qualifies for the host change.
  if (/^https:\/\/content\.luanti\.org\/uploads\/[a-zA-Z0-9]{10}\.(png|jpg|webp)\.png$/.test(original)) {
    expect(replacement).toBe(original.replace("://content.", "://cdn.content.").slice(0, -4));
    return "https://cdn.content.luanti.org";
  }
  return new URL(original).origin;
}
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
    if (source.screenshotRepairs) {
      const repairs = source.screenshotRepairs;
      expect(source.editionId).toBeTruthy();
      expect(source.source).toBe("Project");
      expect(new Set(repairs.map(r => r.index)).size).toBe(repairs.length);
      expect(new Set(repairs.map(r => r.url)).size).toBe(repairs.length);
      for (const { index, original, url, width, height } of repairs) {
        expect(Number.isInteger(index) && index >= 0).toBe(true);
        const image = new URL(url);
        expect(image.protocol).toBe("https:");
        expect(image.origin).toBe(expectedRepairOrigin(original, url));
        expect(image.username + image.password + image.port + image.search + image.hash).toBe("");
        expect(repairs.some(r => r.original === url)).toBe(false);
        expect(width).toBeGreaterThanOrEqual(1000);
        expect(height).toBeGreaterThanOrEqual(600);
      }
    }
    if (source.coverRepair) {
      const repair = source.coverRepair;
      expect(source.editionId).toBeTruthy();
      expect(source.source).toBe("Project");
      expect(new URL(repair.original).pathname).toBe(source.coverPath);
      expect(new URL(repair.url).origin).toBe(expectedRepairOrigin(repair.original, repair.url));
      expect(repair.url).not.toBe(repair.original);
    }
    for (const key of ["wide", "poster", "logo", "coverRepair"] as const) {
      const image = source[key];
      if (!image) continue;
      const url = new URL(image.url);
      expect(url.protocol).toBe("https:");
      expect(url.username + url.password + url.search + url.hash + url.port).toBe("");
      expect(url.hostname).not.toContain("blob.vercel-storage.com");
      expect(image.width).toBeGreaterThanOrEqual(key === "wide" ? 1000 : 480);
      expect(image.height).toBeGreaterThanOrEqual(key === "wide" || key === "coverRepair" ? 600 : key === "logo" ? 160 : 700);
      if ("product" in source && source.source === "Steam")
        expect(url.pathname).toContain("/apps/" + source.product + "/");
    }
  }
});

it.each([
  "arma-cold-war-assault-remastered/fdfmod",
  "mechwarrior-3/unmech3",
  "openra/crystallized-nexus",
  "star-wars-jedi-knight-ii/nemesis-of-katarn",
  "stardew-valley/unlimited-players",
] as const)("uses only the reviewed project art for %s", key => {
  const [gameSlug, slug] = key.split("/");
  const row = records[key];
  const parent = { ...game, slug: gameSlug, coverImage: row.coverPath };
  const edition = { slug, gameSlug, id: row.editionId, name: row.title, status: "active", visibility: "public", branding: {} } as Edition;
  const art = editionArtwork(parent, edition);
  expect(art).toEqual({ wide: row.wide.url });
  expect(linkEvidence(gameSlug, slug, art)?.source).toBe("Project");
  expect(linkEvidence(gameSlug, slug, { logo: "https://example.com" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, visibility: "hidden" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, name: "Different build" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, branding: { heroImage: "/custom.webp" } })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, id: "replacement" })).toBeUndefined();
});

it("shows the Quarm logo only on its own server even when EverQuest editions share a cover", () => {
  const row = records["everquest/project-quarm"];
  const parent = { ...game, slug: "everquest", title: "EverQuest", coverImage: row.coverPath };
  const edition = {
    slug: "project-quarm", gameSlug: parent.slug, id: row.editionId, name: row.title,
    status: "active", visibility: "public", branding: { heroImage: row.coverPath + "?t=1" },
  } as Edition;
  const art = editionArtwork(parent, edition);
  expect(art).toEqual({ logo: "https://projectquarm.com/quarm_logo2.png" });
  expect(linkEvidence(parent.slug, edition.slug, art)?.logo).toEqual(row.logo);
  expect(editionArtwork(parent, { ...edition, slug: "project-99" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, branding: { heroImage: "/custom.webp" } })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, visibility: "hidden" })).toBeUndefined();
});

it.each(["discovery", "crossfire"] as const)("keeps Freelancer's %s screenshot specific to its own edition", slug => {
  const row = records[`freelancer/${slug}`];
  const other = slug === "discovery" ? "crossfire" : "discovery";
  const base = { ...game, slug: "freelancer", coverImage: row.coverPath };
  const edition = {
    slug, id: row.editionId, gameSlug: base.slug, name: row.title,
    status: "active", visibility: "public", branding: {},
  } as Edition;
  expect(editionArtwork(base, edition)).toEqual({ wide: row.wide.url });
  expect(editionArtwork(base, { ...edition, slug: other })).toBeUndefined();
  expect(editionArtwork(base, { ...edition, id: "new-database-id" })).toBeUndefined();
  expect(editionArtwork(base, { ...edition, branding: { heroImage: "/custom.webp" } })).toBeUndefined();
});

it("keeps the Freedoom gallery images specific to the base game and GZDoom", () => {
  const parent = { ...game, slug: "freedoom", title: "Freedoom", coverImage: records.freedoom.coverPath };
  const entry = records["freedoom/gzdoom"];
  const edition = {
    slug: "gzdoom", gameSlug: parent.slug, id: entry.editionId, name: entry.title,
    status: "active", visibility: "public", branding: {},
  } as Edition;
  const linkedArt = gameArtwork(parent);
  expect(linkedArt?.wide).toBe("https://freedoom.github.io/img/screenshots/p1_6.jpg");
  expect(editionArtwork({ ...parent, linkedArt }, edition)?.wide).toBe("https://freedoom.github.io/img/screenshots/p2_7.jpg");
  expect(editionArtwork({ ...parent, linkedArt }, { ...edition, slug: "zandronum" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, visibility: "hidden" })).toBeUndefined();
});

it.each(["zandronum", "dsda-doom"] as const)("uses the verified Freedoom capture only for %s", slug => {
  const row = records[`freedoom/${slug}`];
  const parent = { ...game, slug: "freedoom", title: "Freedoom", coverImage: records.freedoom.coverPath };
  const edition = {
    slug, gameSlug: parent.slug, id: row.editionId, name: row.title,
    status: "active", visibility: "public", branding: {},
  } as Edition;
  const art = editionArtwork(parent, edition);
  expect(art?.wide).toMatch(/^https:\/\/playbound\.club\/media\/artwork\/[a-f0-9]{64}\.webp$/);
  expect(linkEvidence(parent.slug, slug, art)).toMatchObject({
    source: "PlayBound capture", wide: { url: row.wide.url, width: 2560, height: 1440 },
  });
  expect(editionArtwork(parent, { ...edition, id: "replacement" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, visibility: "hidden" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, branding: { heroImage: "/curated.webp" } })).toBeUndefined();
  vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
  expect(editionArtwork(parent, edition)).toBeUndefined();
});

it("delivers only the exact failing gallery URLs and keeps the editor and scene stable", () => {
  const row = reviewedScenes["privateer-gemini-gold"];
  const screenshots = ["custom.jpg", row.original + "?v=2", "/other.png", "/keep.jpg", row.original];
  const original = { ...game, slug: "privateer-gemini-gold", title: row.gameTitle,
    coverImage: row.gameCover, screenshots } as Game;
  const result = projectGameArtwork(original);
  expect(result.linkedArt?.wide).toBe(row.wide.url);
  expect(result.screenshots).toEqual([...screenshots.slice(0, 4), row.wide.url]);
  expect(original.screenshots?.[4]).toBe(row.original);
  expect(projectGameArtwork(result)).toEqual(result);
  expect(Object.values(galleryFiles)).toContain(row.original);
  vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
  expect(projectGameArtwork(original)).toEqual(original);
});

it("repairs the retired OpenPrivateer launcher image only in its original gallery slot", () => {
  const row = records["privateer-gemini-gold/openprivateer"];
  const repair = row.screenshotRepairs[0];
  const parent = { ...game, slug: "privateer-gemini-gold" };
  const shots = Array.from({ length: 11 }, (_, index) => "/shots/" + index + ".png");
  shots[10] = repair.original;
  const edition = {
    id: row.editionId, name: row.title, gameSlug: parent.slug, slug: "openprivateer",
    status: "active", visibility: "public", branding: { heroImage: row.coverPath, screenshots: shots },
  } as Edition;
  const project = (screenshots: string[]) => projectEditionArtwork(parent, {
    ...edition, branding: { ...edition.branding, screenshots },
  }).branding.screenshots;
  expect(project(shots)).toEqual([...shots.slice(0, 10), repair.url]);
  expect(shots[10]).toBe(repair.original);
  const edited = [...shots.slice(0, 10), "/my-replacement.png"];
  expect(project(edited)).toEqual(edited);
  const reordered = [repair.original, ...shots.slice(0, 10)];
  expect(project(reordered)).toEqual(reordered);
  const alreadyPresent = [repair.url, ...shots.slice(1)];
  expect(project(alreadyPresent)).toEqual(alreadyPresent);
});

it.each(["asuna", "exile", "mineclonia", "nodecore", "voxelibre"])(
  "repairs only unchanged Luanti uploads for %s without modifying the catalog", slug => {
    const row = (records as Record<string, RecordLink>)["luanti/" + slug];
    const parent = { ...game, slug: "luanti", status: "published" } as Game;
    const screenshots = row.screenshotRepairs!.map(r => r.original);
    const heroImage = row.coverRepair!.original;
    const edition = {
      slug, gameSlug: parent.slug, id: row.editionId, name: row.title,
      visibility: "public", status: "active", branding: { heroImage, screenshots },
    } as Edition;
    const repaired = projectEditionArtwork(parent, edition);
    expect(repaired.branding.heroImage).toBe(row.coverRepair!.url);
    expect(repaired.branding.screenshots).toEqual(row.screenshotRepairs!.map(r => r.url));
    expect(edition.branding.heroImage).toBe(heroImage);
    expect(edition.branding.screenshots).toEqual(row.screenshotRepairs!.map(r => r.original));
    const changed = { ...edition, branding: { heroImage, screenshots: ["/custom.jpg", ...screenshots.slice(1)] } };
    expect(projectEditionArtwork(parent, changed).branding.screenshots?.[0]).toBe("/custom.jpg");
    const custom = { ...edition, branding: { heroImage: "/custom.jpg", screenshots } };
    expect(projectEditionArtwork(parent, custom)).toBe(custom);
  },
);

it("uses gallery artwork only while the editor keeps that exact screenshot in place", () => {
  const scenes: Record<string, Scene> = reviewedScenes;
  for (const [key, row] of Object.entries(choices)) {
    expect(Object.hasOwn(records, key)).toBe(false);
    const [slug, editionSlug] = key.split("/");
    const url = new URL(row.wide.url);
    expect(url.protocol).toBe("https:");
    expect(url.search + url.hash + url.port + url.username + url.password).toBe("");
    expect(row.wide.width).toBeGreaterThanOrEqual(1200);
    expect(row.wide.height).toBeGreaterThanOrEqual(700);
    const scene = scenes[key];
    const base = { ...game, slug, title: row.title, coverImage: scene?.gameCover ?? row.coverPath };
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
    // A reviewed mark can accompany the same gallery shot, never a different one.
    if (scene?.wide?.url === row.wide.url && scene.index === row.index) {
      expect(art).toEqual({
        wide: row.wide.url, logo: scene.logo?.url, scene: "game",
        ...(scene.lightLogoBackdrop && { logoBackdrop: "light" }),
      });
      expect(linkEvidence(slug, editionSlug, art)?.logo).toEqual(scene.logo);
    } else {
      expect(art).toEqual({ wide: row.wide.url });
    }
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

it("keeps distinct SWG projects separate even when their original covers are the same", () => {
  const parent = { ...game, slug: "star-wars-galaxies" };
  const legends = records["star-wars-galaxies/legends"];
  const restoration = records["star-wars-galaxies/restoration"];
  const build = {
    id: legends.editionId, gameSlug: parent.slug, slug: "legends", name: legends.title,
    status: "active", visibility: "public", branding: { heroImage: legends.coverPath },
  } as Edition;
  expect(editionArtwork(parent, build)?.wide).toBe(legends.wide.url);
  expect(editionArtwork(parent, { ...build, slug: "restoration" })).toBeUndefined();
  expect(editionArtwork(parent, {
    ...build, slug: "restoration", name: restoration.title, id: restoration.editionId,
    branding: { heroImage: restoration.coverPath },
  })?.wide).toBe(restoration.wide.url);
});

it.each([
  "descent/dxx-rebirth",
  "dragons-dogma-online/legacyddon",
  "freelancer/freelancer-hd-fluf",
] as const)("keeps the logo and scene together only for the matching %s edition", key => {
  const [gameSlug, slug] = key.split("/");
  const row = records[key];
  const parent = { ...game, slug: gameSlug, coverImage: row.coverPath };
  const edition = {
    id: row.editionId, name: row.title, slug, gameSlug: parent.slug,
    status: "active", visibility: "public", branding: {},
  } as Edition;
  const art = editionArtwork(parent, edition);
  expect(art).toEqual({ logo: row.logo.url, wide: row.wide.url });
  expect(linkEvidence(parent.slug, slug, art)).toMatchObject({
    logo: row.logo, wide: row.wide, source: "Project",
  });
  expect(linkEvidence(parent.slug, slug, { logo: row.logo.url })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, id: "replacement" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, visibility: "hidden" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, name: "Different build" })).toBeUndefined();
  expect(editionArtwork(parent, { ...edition, branding: { heroImage: "/new-cover.jpg" } })).toBeUndefined();
});
