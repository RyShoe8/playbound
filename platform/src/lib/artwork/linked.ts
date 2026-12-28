import records from "./links.json";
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
};

// Server projection only. Never put the full link index in a client component,
// copy it into a catalog document, or fetch store metadata on the play path.
const links: Readonly<Record<string, RecordLink>> = records;
export type LinkedArt = { wide?: string; poster?: string };

function pathOf(src?: string | null) {
  if (!src) return "";
  try {
    return new URL(src, "https://playbound.club").pathname;
  } catch {
    return null;
  }
}
function select(row?: RecordLink): LinkedArt | undefined {
  if (!row || !experienceRollout().wideArt) return;
  return {
    ...(row.wide && { wide: row.wide.url }),
    ...(row.poster && { poster: row.poster.url }),
  };
}

export function gameArtwork(game: Pick<Game, "slug" | "title" | "status" | "coverImage">) {
  const entry = links[game.slug];
  if (
    game.status !== "published" ||
    !entry ||
    entry.editionId ||
    entry.title !== game.title ||
    entry.coverPath !== pathOf(game.coverImage)
  )
    return;
  return select(entry);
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
  const entry = links[game.slug + "/" + edition.slug];
  if (
    !entry ||
    entry.editionId !== edition.id ||
    entry.title !== edition.name ||
    entry.coverPath !== pathOf(cover)
  )
    return;
  return select(entry);
}

// Only look up measurements after matching the active catalog record. An
// editor changing a cover retires its old link automatically.
export function linkEvidence(gameSlug: string, editionSlug: string | undefined, art?: LinkedArt) {
  if (!art) return;
  const key = editionSlug && editionSlug !== "official" ? gameSlug + "/" + editionSlug : gameSlug;
  const entry = links[key];
  if (entry && entry.wide?.url === art.wide && entry.poster?.url === art.poster) {
    const { source, product, wide, poster } = entry;
    return { source, product, wide, poster };
  }
}
