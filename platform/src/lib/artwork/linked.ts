import { applyLayout, editionIdentity } from "./selection";
import { editionShowcase, type EditionShowcase } from "./editionShowcase";
import records from "./links.json";
import { reviewedSource } from "./reviewedMedia";
import choices from "./gallery.json";
import galleryFiles from "./galleryFiles.json";
import reviewedScenes from "./scenes.json";
import { experienceRollout } from "../experienceRollout";
import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";

type Asset = { url: string; width: number; height: number };
export type RecordLink = {
  title: string;
  coverPath: string;
  editionId?: string;
  source: string;
  product?: string;
  wide?: Asset;
  poster?: Asset;
  logo?: Asset;
  coverRepair?: Asset & { original: string };
  screenshotRepairs?: (Asset & { index: number; original: string })[];
};

// Server projection only. Never put the full link index in a client component,
// copy it into a catalog document, or fetch store metadata on the play path.
const galleries: Readonly<Record<string, RecordLink & { index: number; wide: Asset }>> = Object.fromEntries(
  Object.entries(choices).map(([key, choice]) => [key, { ...choice, source: "Catalog gallery" }]),
);
const links: Readonly<Record<string, RecordLink>> = { ...galleries, ...records };
export type LinkedArt = {
  showcase?: EditionShowcase;
  /** Small portrait for headings and library rows. Never use as a full-size cover. */
  tile?: string;
  cardThumbnail?: boolean;
  cardPath?: string;
  wide?: string;
  poster?: string;
  logo?: string;
  logoBackdrop?: "light";
  scene?: "game" | "edition";
  arcade?: { screenshot: string; logo: string };
};

export type Scene = {
  source?: string;
  gameTitle: string;
  gameCover: string;
  steamId?: string;
  editionId?: string;
  title?: string;
  editionCover?: string;
  editionGallery?: boolean;
  // Bind a logo to the exact store or project image already selected by the link index.
  linkedWide?: string;
  // A framed screenshot is only used in the media viewer. Cards keep their original artwork.
  arcade?: { screenshot: Asset; logo: Asset };
  index?: number;
  original?: string;
  wide?: Asset;
  logo?: Asset;
  lightLogoBackdrop?: boolean;
  posterIndex?: number;
  parentPoster?: boolean;
  // A project's portrait tile belongs to one release, never to its parent gallery.
  tile?: { website: string; version: string; image: Asset };
  poster?: Asset;
};

// Some project galleries serve valid originals to the image cache but fail
// in embedded browsers. Keep the editor URLs, order and slot count intact.
const delivered = new Map(Object.entries(galleryFiles).map(([id, url]) =>
  [url, "https://playbound.club/media/cards/" + id + ".full.webp"]));

const scenes: Readonly<Record<string, Scene>> = reviewedScenes;
type ArtGame = Pick<Game, "slug" | "title" | "status" | "coverImage" | "screenshots" | "steamAppId" | "mediaLayout"> & Partial<Pick<Game, "githubRepo" | "website">> & { linkedArt?: LinkedArt };

function absolute(url?: string | null) {
  return url?.startsWith("/") ? "https://playbound.club" + url : url;
}

// A scene is a display choice. The original gallery, numbering and editor
// values stay intact. A game screenshot is not evidence of a mod feature.
function withScene(game: ArtGame, previous?: LinkedArt, edition?: Edition): LinkedArt | undefined {
  const key = edition ? game.slug + "/" + edition.slug : game.slug;
  const scene = scenes[key];
  if (!scene || scene.gameTitle !== game.title || scene.gameCover !== absolute(game.coverImage) ||
      (game.steamAppId && scene.steamId && scene.steamId !== String(game.steamAppId)) ||
      scene.editionId !== edition?.id || scene.title !== edition?.name) return previous;
  if (edition && (edition.virtual || scene.editionCover !== (absolute(edition.branding.heroImage) || ""))) return previous;

  const gallery = scene.editionGallery ? edition?.branding.screenshots : game.screenshots;
  if (scene.arcade) {
    const { screenshot, logo } = scene.arcade;
    if (edition || scene.index == null || absolute(gallery?.[scene.index]) !== screenshot.url) return previous;
    return { ...previous, arcade: { screenshot: screenshot.url, logo: logo.url } };
  }
  if (scene.wide) {
    if (scene.index == null) return previous;
    const selected = absolute(gallery?.[scene.index]);
    const expected = scene.original ?? scene.wide.url;
    if (!selected || (selected !== expected && selected !== delivered.get(expected))) return previous;
  }
  if (scene.linkedWide && previous?.wide !== scene.linkedWide) return previous;
  const tile = scene.tile && edition?.links?.website === scene.tile.website &&
    edition.version === scene.tile.version ? scene.tile.image : undefined;
  if (scene.tile && !tile && !scene.wide && !scene.linkedWide && !scene.logo && !scene.poster) return previous;
  if (scene.poster) {
    const poster = scene.parentPoster
      ? game.linkedArt?.poster || game.coverImage
      : scene.posterIndex != null && game.screenshots?.[scene.posterIndex];
    if (!poster || absolute(poster) !== scene.poster.url) return previous;
  }
  return {
    ...previous,
    ...(scene.wide && { wide: scene.wide.url, scene: scene.editionGallery ? "edition" as const : "game" as const }),
    ...(scene.linkedWide && { scene: edition ? "edition" as const : "game" as const }),
    ...(scene.logo && { logo: scene.logo.url }),
    ...(scene.logo && scene.lightLogoBackdrop && { logoBackdrop: "light" as const }),
    ...(scene.poster && { poster: scene.poster.url }),
    ...(tile && { tile: tile.url }),
  };
}

function pathOf(src?: string | null) {
  if (!src) return "";
  try {
    return new URL(src, "https://playbound.club").pathname;
  } catch {
    return null;
  }
}
// Gallery selections only choose among images the editor still publishes.
// Changing the original, its position, or its host retires that selection.
function select(key: string, row: RecordLink, screenshots?: string[]): LinkedArt | undefined {
  if (!experienceRollout().wideArt) return;
  const choice = galleries[key];
  if (choice) {
    const current = screenshots?.[choice.index];
    if (typeof current !== "string") return;
    const original = current.startsWith("/") ? "https://playbound.club" + current : current;
    if (original !== choice.wide.url) return;
  }
  return {
    ...(row.logo && { logo: row.logo.url }),
    ...(row.wide && { wide: row.wide.url }),
    ...(row.poster && { poster: row.poster.url }),
  };
}

export function gameArtwork(game: ArtGame): LinkedArt | undefined {
  if (game.status !== "published" || !experienceRollout().wideArt) return;
  return applyLayout(reviewedGameArtwork(game), {
    title: game.title, product: game.steamAppId || game.githubRepo || game.website,
    cover: game.coverImage, shots: game.screenshots,
  }, game.mediaLayout);
}

function reviewedGameArtwork(game: ArtGame) {
  if (game.status !== "published" || !experienceRollout().wideArt) return;
  const entry = links[game.slug];
  if (!entry) return withScene(game);
  if (
    entry.editionId ||
    (entry.source === "Steam" && game.steamAppId && entry.product !== String(game.steamAppId)) ||
    entry.title !== game.title ||
    entry.coverPath !== pathOf(game.coverImage)
  ) return;
  return withScene(game, select(game.slug, entry, game.screenshots));
}

// Persistent Next caches may outlive a release. Re-select from the original
// catalog fields and discard a previous deployment's art without mutating it.
export function projectGameArtwork(game: Game): Game {
  const original = { title: game.title, product: game.steamAppId || game.githubRepo || game.website,
    cover: game.coverImage, shots: game.screenshots };
  const source = reviewedSource(original, game);
  if (source !== original) game = { ...game, coverImage: source.cover ?? undefined, screenshots: source.shots };
  const linkedArt = gameArtwork(game);
  const repair = game.status === "published" && experienceRollout().wideArt &&
    game.screenshots?.some(url => delivered.has(url));
  if (!linkedArt && !game.linkedArt && !repair) return game;
  const result = { ...game };
  if (repair) result.screenshots = game.screenshots?.map(url => delivered.get(url) ?? url);
  if (linkedArt) result.linkedArt = linkedArt;
  else delete result.linkedArt;
  return result;
}

export function editionArtwork(game: Game, edition: Edition): LinkedArt | undefined {
  const reviewed = reviewedEditionArtwork(game, edition);
  if (!edition.mediaLayout || edition.virtual || edition.slug === "official" || game.status !== "published" ||
      edition.status !== "active" || edition.visibility !== "public" || game.slug !== edition.gameSlug ||
      !experienceRollout().wideArt) return reviewed;
  const art = applyLayout(reviewed, {
    title: edition.name, ...editionIdentity(edition), cover: edition.branding.heroImage,
    shots: edition.branding.screenshots, logo: edition.branding.logo,
  }, edition.mediaLayout);
  return art?.scene === "game" && art.wide === edition.mediaLayout.wide ? { ...art, scene: "edition" } : art;
}

function reviewedEditionArtwork(game: Game, edition: Edition) {
  if (
    game.status !== "published" ||
    edition.status !== "active" ||
    edition.visibility !== "public" ||
    game.slug !== edition.gameSlug ||
    !experienceRollout().wideArt
  )
    return;
  const cover = edition.branding.heroImage || game.coverImage;
  if (edition.virtual || edition.slug === "official") {
    const inherited = pathOf(cover) === pathOf(game.coverImage) ? game.linkedArt : undefined;
    return edition.virtual ? inherited : withScene(game, inherited, edition);
  }
  const key = game.slug + "/" + edition.slug;
  const entry = links[key];
  if (!entry) return withScene(game, undefined, edition);
  if (
    entry.editionId !== edition.id ||
    entry.title !== edition.name ||
    entry.coverPath !== pathOf(cover)
  ) return;
  return withScene(game, select(key, entry, edition.branding.screenshots), edition);
}

// Resolve the display gallery before selecting a scene or applying a layout.
// The catalog editor continues to read stored branding directly.
export function projectEditionArtwork(game: Game, edition: Edition): Edition {
  if (game.status === "published" && !edition.virtual && game.slug === edition.gameSlug) {
    const original = { title: edition.name, ...editionIdentity(edition), cover: edition.branding.heroImage,
      shots: edition.branding.screenshots };
    const source = reviewedSource(original, edition);
    if (source !== original) edition = { ...edition, branding: { ...edition.branding,
      heroImage: source.cover ?? undefined, screenshots: source.shots } };
  }
  const projected = projectLinks(game, edition);
  const showcase = game.status === "published" && !edition.virtual && game.slug === edition.gameSlug &&
    experienceRollout().wideArt && editionShowcase({
      ...editionIdentity(projected), title: projected.name, cover: projected.branding.heroImage,
      shots: projected.branding.screenshots, logo: projected.linkedArt?.logo || projected.branding.logo,
    }, edition, game.screenshots);
  if (showcase) {
    // A curator's active landscape takes precedence over our gallery pick.
    // Keep the original shot and its source credit on its own slide.
    const manual = projected.mediaLayout?.manual && projected.mediaLayout.wide;
    if (manual && manual === projected.linkedArt?.wide && manual !== showcase.image) {
      showcase.landscape = manual;
    }
    return { ...projected, linkedArt: { ...projected.linkedArt, showcase } };
  }
  if (projected.linkedArt?.showcase) {
    const clean = { ...projected, linkedArt: { ...projected.linkedArt } };
    delete clean.linkedArt.showcase;
    return clean;
  }
  return projected;
}

function projectLinks(game: Game, edition: Edition): Edition {
  const row = links[game.slug + "/" + edition.slug];
  const linkedArt = editionArtwork(game, edition);
  if (!linkedArt) return edition;
  if (edition.virtual || edition.slug === "official" || !row) return { ...edition, linkedArt };

  let branding = edition.branding;
  if (row.coverRepair && branding.heroImage === row.coverRepair.original) {
    branding = { ...branding, heroImage: row.coverRepair.url };
  }
  // Never add slots or move editor-selected screenshots. Preserve numbering
  // for media links, even when a curator fixes just one broken image.
  const shots = branding.screenshots;
  if (shots?.length && row.screenshotRepairs) {
    const replacements = row.screenshotRepairs.filter(({ index, original, url }) =>
      shots[index] === original && !shots.includes(url)
    );
    if (replacements.length) {
      const screenshots = [...shots];
      for (const { index, url } of replacements) screenshots[index] = url;
      branding = { ...branding, screenshots };
    }
  }
  return { ...edition, branding, linkedArt };
}

// Only look up measurements after matching the active catalog record. An
// editor changing a cover retires its old link automatically.
export function linkEvidence(gameSlug: string, editionSlug: string | undefined, art?: LinkedArt) {
  if (!art) return;
  const key = editionSlug && editionSlug !== "official" ? gameSlug + "/" + editionSlug : gameSlug;
  const sceneKey = editionSlug && scenes[gameSlug + "/" + editionSlug] ? gameSlug + "/" + editionSlug : key;
  const scene = scenes[sceneKey];
  const entry = links[key];
  if (scene) {
    const original = links[sceneKey];
    if (scene.arcade && art.arcade?.screenshot === scene.arcade.screenshot.url &&
        art.arcade.logo === scene.arcade.logo.url && original?.wide?.url === art.wide &&
        original?.poster?.url === art.poster && original?.logo?.url === art.logo) {
      const { source = "Catalog gallery", product, wide, logo, poster } = original ?? {};
      return { source, product, wide, logo, poster, arcade: scene.arcade };
    }
    const wide = scene.wide ?? original?.wide;
    const logo = scene.logo ?? original?.logo;
    const tile = scene.tile && art.tile === scene.tile.image.url ? scene.tile : undefined;
    const poster = scene.poster ?? original?.poster;
    if (wide?.url === art.wide && logo?.url === art.logo && poster?.url === art.poster) {
      // Adding a parent poster doesn't turn a project's wide image into a gallery screenshot.
      const source = !scene.wide && original?.wide
        ? original.source
        : !wide && (scene.logo || tile) ? "Project"
        : scene.editionId && !scene.editionGallery ? "Base game gallery" : "Catalog gallery";
      return { source: scene.source ?? source, product: original?.product ?? tile?.website ?? scene.steamId,
        wide, logo, poster, ...(tile && { tile: tile.image }) };
    }
  }
  if (entry && entry.wide?.url === art.wide && entry.poster?.url === art.poster && entry.logo?.url === art.logo) {
    const { source, product, wide, poster, logo } = entry;
    return { source, product, wide, poster, logo };
  }
}
