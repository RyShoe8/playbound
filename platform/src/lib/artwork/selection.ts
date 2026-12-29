import type { LinkedArt } from "./linked";
import { mediaUrlFingerprint } from "../mediaDedupe";
import { isScreenshotCandidate } from "../mediaImageFilter";
import stills from "./reviewedStills.json";

// These exact gallery files were decoded and verified as single-frame GIFs.
const reviewedStills = new Set(stills);

type EditionIdentity = {
  gameSlug?: string; slug: string;
  installConfig?: { steam?: { appId?: string } } | null;
  links?: { github?: string | null; website?: string | null };
};
export function editionIdentity(ed: EditionIdentity) {
  const website = ed.links?.website || "";
  const steam = ed.installConfig?.steam?.appId || website.match(/^https:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/i)?.[1];
  return { build: (ed.gameSlug || "") + "/" + ed.slug, product: steam || ed.links?.github || website };
}

export type MediaSource = {
  build?: string;
  title: string;
  product?: string | null;
  cover?: string | null;
  shots?: string[];
  logo?: string | null;
};
export type MediaLayout = {
  build?: string;
  title: string;
  product: string;
  cover: string;
  wide?: string;
  poster?: string;
  manual?: boolean;
  shared?: string;
};

export function safeImage(url: string) {
  if (!url || url.length > 500 || /[\\\s]/.test(url)) return false;
  if (/^\/(games|editions|images|uploads|media)\//.test(url)) return true;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && !u.port;
  } catch { return false; }
}

export function wrongProduct(url: string, product?: string | null) {
  const id = url.match(/\/steam\/apps\/(\d+)\//i)?.[1];
  return !!(id && product && /^\d+$/.test(product) && id !== product);
}

export function eligibleShots(src: MediaSource) {
  const seen = new Set<string>();
  const cover = src.cover && mediaUrlFingerprint(src.cover);
  return (src.shots ?? []).filter(url => {
    if (!safeImage(url) || (!reviewedStills.has(url) && !isScreenshotCandidate(url, { requireRaster: false }))) return false;
    if (/opengraph\.githubassets\.com/i.test(url)) return false;
    if (wrongProduct(url, src.product)) return false;
    const key = mediaUrlFingerprint(url) || url;
    if (key === cover || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function layoutFor(src: MediaSource, wide?: string, poster?: string, manual = true): MediaLayout {
  return { ...(src.build && { build: src.build }), title: src.title, product: src.product || "", cover: src.cover || "", wide, poster, manual };
}

// An automatic choice must be an exact store match. Leave generic project
// images for the Status preview instead of guessing from page order.
export function prepareLayout(src: MediaSource): MediaLayout | undefined {
  if (process.env.PLAYBOUND_DRAFT_ART === "0" || !src.product || !/^\d+$/.test(src.product)) return;
  const wide = eligibleShots(src).find(url => {
    const u = new URL(url, "https://playbound.club");
    return u.hostname.endsWith(".steamstatic.com") &&
      u.pathname.includes("/steam/apps/" + src.product + "/") &&
      /^ss_[a-f0-9]{20,}(?:\.1920x1080)?\.(jpg|png|webp)$/i.test(u.pathname.split("/").pop() || "");
  });
  if (wide) return layoutFor(src, wide, undefined, false);
}

// Return only active slots. Never send review history or removed gallery URLs to clients.
export function activeLayout(raw: unknown, src: MediaSource): MediaLayout | undefined {
  if (!raw || typeof raw !== "object") return;
  const choice = raw as MediaLayout;
  if (choice.build !== src.build || choice.title !== src.title || choice.product !== (src.product || "") || choice.cover !== (src.cover || "")) return;
  const allowed = eligibleShots(src);
  const wide = choice.wide && allowed.includes(choice.wide) ? choice.wide : undefined;
  const poster = choice.poster && allowed.includes(choice.poster) ? choice.poster : undefined;
  const shared = choice.shared && safeImage(choice.shared) ? choice.shared : undefined;
  if (!wide && !poster && !shared && !(choice.manual && !choice.wide && !choice.poster)) return;
  return { ...layoutFor(src, wide, poster, !!choice.manual), ...(shared && { shared }) };
}

export function applyLayout(previous: LinkedArt | undefined, src: MediaSource, choice?: MediaLayout): LinkedArt | undefined {
  const valid = activeLayout(choice, src);
  if (!valid?.wide && !valid?.poster) return previous;
  const art = { ...previous };
  if (valid.wide && (valid.manual || !art.wide)) {
    delete art.arcade;
    art.wide = valid.wide;
    art.scene = "game";
    if (!art.logo && src.logo && safeImage(src.logo)) art.logo = src.logo;
  }
  if (valid.poster && (valid.manual || !art.poster)) art.poster = valid.poster;
  return art;
}
