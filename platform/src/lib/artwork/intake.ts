import { mergeUniqueMediaUrls, mediaUrlFingerprint } from "../mediaDedupe";
import { editionIdentity, eligibleShots, prepareLayout, safeImage, wrongProduct } from "./selection";

export type DraftMedia = {
  title: string;
  steamAppId?: string | null;
  coverImage?: string | null;
  screenshots?: string[];
  videos?: string[];
  mediaLayout?: unknown;
};

// Existing positions can be referenced by a reviewed scene, a local override
// or an editor's manual selection. Only deduplicate additions.
export function appendMedia(current: string[] = [], additions: string[] = [], limit = 20) {
  current ??= [];
  additions ??= [];
  const held = new Set(current.map(mediaUrlFingerprint));
  const fresh = mergeUniqueMediaUrls([], additions, additions.length)
    .filter(url => !held.has(mediaUrlFingerprint(url)));
  return current.concat(fresh.slice(0, Math.max(0, limit - current.length)));
}

export function prepareMediaPatch(game: DraftMedia, fields: Record<string, unknown>) {
  const incoming = fields as Partial<DraftMedia>;
  const product = incoming.steamAppId || game.steamAppId;
  const useCover = incoming.coverImage && safeImage(incoming.coverImage) && !wrongProduct(incoming.coverImage, product);
  const cover = game.coverImage || (useCover ? incoming.coverImage : undefined);
  if (game.coverImage || !useCover) delete fields.coverImage;
  const newShots = eligibleShots({ title: game.title, product, cover, shots: incoming.screenshots });
  const shots = appendMedia(game.screenshots, newShots);
  const videos = appendMedia(game.videos, incoming.videos, 10);
  if (shots.length > (game.screenshots?.length ?? 0)) fields.screenshots = shots;
  else delete fields.screenshots;
  if (videos.length > (game.videos?.length ?? 0)) fields.videos = videos;
  else delete fields.videos;
  if (!game.mediaLayout) {
    const layout = prepareLayout({ title: incoming.title || game.title, product, cover, shots });
    if (layout) fields.mediaLayout = layout;
  }
}

export function draftLayout(game: DraftMedia) {
  return prepareLayout({ title: game.title, product: game.steamAppId, cover: game.coverImage, shots: game.screenshots });
}

export function editionLayout(edition: Parameters<typeof editionIdentity>[0] & {
  name: string;
  branding?: { heroImage?: string | null; screenshots?: string[] };
}) {
  return prepareLayout({ title: edition.name, ...editionIdentity(edition), cover: edition.branding?.heroImage, shots: edition.branding?.screenshots });
}
