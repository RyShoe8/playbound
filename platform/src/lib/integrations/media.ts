import type { Game } from "../data/types";
import type { Edition } from "../editionTypes";
import type { LinkedArt } from "../artwork/linked";
import { applyLayout, editionIdentity, eligibleShots, wrongProduct } from "../artwork/selection";
import { cardSource } from "../artwork/card";

export type MediaRow = {
  id?: string;
  name: string;
  editor: string;
  cover?: string;
  coverIssue?: string;
  wide?: string;
  card?: string;
  poster?: string;
  logo?: string;
  wordmark?: string;
  reference?: boolean;
  count: number;
  videos: number;
  gaps: string[];
  shared?: string;
  sharedKept?: boolean;
  published: boolean;
  editable: boolean;
  source: "Selected" | "Linked" | "Gallery" | "Cover" | "Inherited" | "Missing";
};

export function mediaRows(game: Game, editions: Edition[]): MediaRow[] {
  const base = "/admin/games/" + encodeURIComponent(game.slug);
  function row(ed?: Edition): MediaRow {
    const b = ed?.branding;
    const original = (ed ? b?.screenshots : game.screenshots)?.filter(Boolean) ?? [];
    const videos = (ed ? b?.videos : game.videos)?.filter(Boolean).length ?? 0;
    const cover = ed ? b?.heroImage : game.coverImage;
    const placeholder = !!cover && /^https:\/\/opengraph\.githubassets\.com\//i.test(cover);
    const identity = ed ? editionIdentity(ed) : { product: game.steamAppId || game.githubRepo || game.website };
    const coverIssue = !cover ? "No cover image" : placeholder ? "Replace the project link preview with a game cover"
      : wrongProduct(cover, identity.product) ? "Replace the cover from another Steam game" : undefined;
    const shots = eligibleShots({ title: ed?.name ?? game.title, ...identity, cover, shots: original });
    const layout = ed ? ed.mediaLayout : game.mediaLayout;
    const linked: LinkedArt | undefined = ed ? ed.linkedArt : game.linkedArt;
    const art = linked ?? applyLayout(undefined, {
      title: ed ? ed.name : game.title,
      ...identity,
      cover, shots, logo: b?.logo,
    }, layout);
    const wide = art?.wide;
    const fallback = cover || b?.logo || game.coverImage;
    const card = cardSource(wide) ? wide : (ed && art?.logo) || fallback || wide;
    const logo = art?.logo || art?.arcade?.logo || b?.logo;
    const gaps: string[] = [];
    if (!ed && coverIssue) gaps.push("Cover");
    if (ed && coverIssue && !wide) gaps.push("banner");
    const wordmark = art?.showcase?.wordmark;
    if (ed && !logo && !wordmark) gaps.push("logo");
    if (!shots.length) gaps.push(ed ? "screenshots" : "Screenshots");
    if (!videos) gaps.push(ed ? "video" : "Video");
    return {
      published: game.status === "published" && (!ed || (ed.status === "active" && ed.visibility === "public")),
      editable: !ed || (ed.slug !== "official" && /^[a-f\d]{24}$/i.test(ed.id)),
      sharedKept: !!layout?.shared && layout.shared === card,
      id: ed?.id, name: ed ? ed.name : game.title,
      editor: ed ? base + "/editions/" + encodeURIComponent(ed.id) + "/edit" : base + "/edit",
      cover, card, coverIssue,
      wide: art?.arcade?.screenshot || wide || shots[0] || fallback,
      poster: art?.poster || fallback, logo, wordmark, reference: art?.showcase?.reference, count: shots.length, videos, gaps,
      source: layout && (layout.wide || layout.poster) ? "Selected" : wide ? "Linked" :
        shots.length ? "Gallery" : cover ? "Cover" : fallback ? "Inherited" : "Missing",
    };
  }
  const rows = [row(), ...editions.filter(ed => !ed.virtual && ed.status !== "archived" &&
    ed.status !== "deprecated" && (!ed.gameSlug || ed.gameSlug === game.slug)).map(row)];
  const seen = new Map<string, string>();
  for (const item of rows) {
    if (!item.card) continue;
    const key = item.card.replace(/^https:\/\/playbound\.club\//, "/");
    const sibling = seen.get(key);
    if (sibling) item.shared = sibling;
    else seen.set(key, item.name);
  }
  return rows;
}
