import { canOptimizeImage } from "../imageHosts";
import type { LinkedArt } from "./linked";
import sources from "./cards.json";

// Only these reviewed images get a fixed thumbnail on hosts outside Next's
// optimizer patterns. Never send an arbitrary URL to the card endpoint.
const paths = new Map(Object.entries(sources).map(([id, url]) => [url, "/media/cards/" + id + ".webp"]));

function fixedPath(wide: string) {
  const gallery = /^https:\/\/playbound\.club\/media\/cards\/([a-f0-9]{20})\.full\.webp$/.exec(wide);
  return gallery ? "/media/cards/" + gallery[1] + ".webp" : paths.get(wide);
}

export function cardSource(wide?: string) {
  if (!wide) return;
  return canOptimizeImage(wide) ? wide : fixedPath(wide);
}

/** The server owns the optimizer policy. Send only a capability for this exact wide asset. */
export function launcherArt(art?: LinkedArt): LinkedArt | undefined {
  if (!art) return;
  const absolute = (url: string) => url.startsWith("/") ? "https://playbound.club" + url : url;
  const cardPath = art.wide && fixedPath(art.wide);
  const clean = { ...art };
  delete clean.cardPath;
  return {
    ...clean,
    ...(art.showcase && { showcase: {
      ...art.showcase, image: absolute(art.showcase.image),
      ...(art.showcase.landscape && { landscape: absolute(art.showcase.landscape) }),
      ...(art.showcase.wordmark && { wordmark: absolute(art.showcase.wordmark) }),
    } }),
    ...(art.wide && { wide: absolute(art.wide), cardThumbnail: canOptimizeImage(art.wide) }),
    ...(cardPath && { cardPath }),
    ...(art.poster && { poster: absolute(art.poster) }),
    ...(art.logo && { logo: absolute(art.logo) }),
  };
}
