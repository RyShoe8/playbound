import type { MediaSource } from "./selection";
import { additionalStill } from "./editionShowcase";
import reviewed from "./reviewedMedia.json";
import projectGalleries from "./projectGalleries.json";
import { experienceRollout } from "../experienceRollout";
import records from "./links.json";

type GameReview = {
  title: string;
  product?: string;
  cover?: { from: string; to: string };
  gallery?: { from: string[]; to: string[] };
  replace?: { index: number; from: string; to: string }[];
};
type EditionReview = {
  id: string;
  title: string;
  product: string;
  cover?: string;
  original?: string[];
  screenshots: string[];
};
const games: Readonly<Record<string, GameReview>> = reviewed.games;
const editions: Readonly<Record<string, EditionReview>> = reviewed.editions;
type Gallery = Required<EditionReview> & { replacementCover?: string };
const galleries: Readonly<Record<string, Gallery>> = projectGalleries;

type Context = { slug: string; status?: string; id?: string; visibility?: string };
const links: Readonly<Record<string, { source: string; product?: string }>> = records;

// The comparison picker, saved layout validation and public responses must see
// the same choices. The full editor and write guards still use the raw record.
export function reviewedSource(src: MediaSource, ctx: Context): MediaSource {
  if (!experienceRollout().wideArt) return src;
  if (src.build) {
    const added = additionalStill(src, ctx);
    if (added) return added;
    // A project can have a gallery without a linked card. Bind it to the
    // original release, including the complete ordered list of editor picks.
    const gallery = galleries[src.build];
    if (gallery) {
      const original = src.shots ?? [];
      if (ctx.id !== gallery.id || ctx.status !== "active" || ctx.visibility !== "public" ||
          src.title !== gallery.title || src.product !== gallery.product ||
          (src.cover || "") !== gallery.cover || original.length !== gallery.original.length ||
          !gallery.original.every((url, index) => original[index] === url)) return src;
      // A retired gallery can be replaced only as a complete, slot-for-slot
      // set. Keep the original editor values and media numbering intact.
      if (gallery.replacementCover) {
        if (gallery.screenshots.length !== original.length) return src;
        return { ...src, cover: gallery.replacementCover, shots: gallery.screenshots.slice() };
      }
      return { ...src, shots: [...original, ...gallery.screenshots] };
    }
    const row = editions[src.build];
    const link = links[src.build];
    if (!row || !ctx.id || row.id !== ctx.id || row.title !== src.title ||
        ctx.visibility !== "public" || ctx.status !== "active" || src.cover) return src;
    if (row.original) {
      if (link?.source !== "Project" || (src.product && src.product !== row.product) ||
          row.original.length !== src.shots?.length || !row.original.every((url, i) => url === src.shots?.[i])) return src;
      return { ...src, shots: [...src.shots, ...row.screenshots] };
    }
    if (src.shots?.length || link?.source !== "Steam" || link.product !== row.product ||
        (src.product && /^\d+$/.test(src.product) && src.product !== row.product)) return src;
    return { ...src, cover: row.cover || src.cover, shots: row.screenshots.slice() };
  }

  const row = games[ctx.slug];
  if (!row || row.title !== src.title || ctx.status !== "published" ||
      (row.product && row.product !== String(src.product))) return src;
  const cover = row.cover && src.cover === row.cover.from ? row.cover.to : src.cover;
  let shots = src.shots;
  const gallery = row.gallery;
  if (gallery && shots && gallery.from.length === shots.length &&
      gallery.from.every((url, i) => url === shots?.[i])) {
    shots = gallery.to.slice();
  }
  if (row.replace && shots) {
    for (const { index, from, to } of row.replace) {
      if (shots[index] !== from || shots.includes(to)) continue;
      if (shots === src.shots) shots = shots.slice();
      shots[index] = to;
    }
  }
  if (cover === src.cover && shots === src.shots) return src;
  return { ...src, cover, shots };
}
