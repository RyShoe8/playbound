import records from "./links.json";
import choices from "./gallery.json";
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
export type LinkedArt = { wide?: string; poster?: string; logo?: string };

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

export function gameArtwork(game: Pick<Game, "slug" | "title" | "status" | "coverImage" | "screenshots" | "steamAppId">) {
  const entry = links[game.slug];
  if (
    game.status !== "published" ||
    !entry ||
    entry.editionId ||
    (entry.source === "Steam" && game.steamAppId && entry.product !== String(game.steamAppId)) ||
    entry.title !== game.title ||
    entry.coverPath !== pathOf(game.coverImage)
  )
    return;
  return select(game.slug, entry, game.screenshots);
}

export function editionArtwork(game: Game, edition: Edition) {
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
    return pathOf(cover) === pathOf(game.coverImage) ? game.linkedArt : undefined;
  }
  const key = game.slug + "/" + edition.slug;
  const entry = links[key];
  if (
    !entry ||
    entry.editionId !== edition.id ||
    entry.title !== edition.name ||
    entry.coverPath !== pathOf(cover)
  )
    return;
  return select(key, entry, edition.branding.screenshots);
}

// Repair a confirmed dead link in public responses only. The editor reads
// stored branding directly. Any host, path or query change ends the repair.
export function projectEditionArtwork(game: Game, edition: Edition): Edition {
  const linkedArt = editionArtwork(game, edition);
  if (!linkedArt) return edition;
  const row = links[game.slug + "/" + edition.slug];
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
  const entry = links[key];
  if (entry && entry.wide?.url === art.wide && entry.poster?.url === art.poster && entry.logo?.url === art.logo) {
    const { source, product, wide, poster, logo } = entry;
    return { source, product, wide, poster, logo };
  }
}
