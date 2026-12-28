import { createSteamCoverLoader } from "./steamCoverLoader.mjs";
import { resizedImageUrl } from "./shared.js";

let steamCovers;

export function resetCoverLoader() {
  steamCovers?.reset();
}

// Event handlers do not survive cloneNode. Rebind the same ordered
// fallbacks to the thumbnail, shelf face and expanded backdrop.
export function bindCoverFallback(img, thumb) {
  const sources = JSON.parse(thumb.dataset.sources);
  const id = thumb.dataset.steamAppId;
  // Preserve explicit catalog/import covers. Check disk before the first
  // automatically generated Steam URL, even if an explicit cover failed.
  const localIndex = id && window.playbound.steamLibraryArt
    ? sources.findIndex(src => src.startsWith("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + id + "/"))
    : -1;
  let index = 0;
  function remote() {
    img.onerror = () => { index++; next(); };
    img.src = sources[index];
  }
  function next() {
    if (index >= sources.length) {
      img.onerror = null;
      img.remove();
    } else if (index === localIndex) {
      steamCovers ??= createSteamCoverLoader(appId => window.playbound.steamLibraryArt(appId));
      steamCovers.observe(img, id, remote);
    } else remote();
  }
  next();
}

// Use the same disk cache and exact-title artwork lookup as the library. An
// imported install can have only a store ID, with no cover in its local record.
export async function recentArt(games, coverWidth = 256) {
  // The compact overlay needs artwork without mounting the full library UI.
  const { steamArt } = await import("./library-owned/steamArt.mjs")
    .catch(() => import("../../platform/public/library-owned/steamArt.mjs"));
  const bySlug = new Map(games.map(game=>{
    const title=game.title||"";
    const fallback=game.slug.startsWith("custom-")
      ? "https://playbound.club/api/library/artwork/"+encodeURIComponent(game.slug)+"?title="+encodeURIComponent(title)
      : "";
    return [game.slug, [...new Set([...(game.covers||[]), ...steamArt(game.slug,null,"https://playbound.club"),fallback].filter(Boolean))]];
  }));
  return (parent,game,entry,hero=false)=>{
    const src=game.coverImage||entry?.coverImage;
    const edition = entry?.editions?.find(e=>e.slug===game.editionSlug);
    const wide = edition?.heroImage || (!game.editionSlug || game.editionSlug==="official" ? entry?.baseHeroImage : null);
    const linked = edition?.linkedArt || (!game.editionSlug || ["official","default","__base__"].includes(game.editionSlug) ? entry?.linkedArt : null);
    const choices=[hero && linked?.wide, !hero && linked?.poster && resizedImageUrl(linked.poster, coverWidth), hero && wide,hero && entry?.screenshots?.[0],src && !hero && resizedImageUrl(src,coverWidth),
      src,entry?.coverImage,game.coverUrl,...(bySlug.get(game.slug)||[]),entry?.screenshots?.[0]];
    const sources=[...new Set(choices.filter(s=>typeof s==="string" && s))];
    if(!sources.length)return;
    const img=new Image();
    img.alt="";
    if(hero)img.className="site-feature-art";
    else img.loading="lazy";
    parent.append(img);
    bindCoverFallback(img,{dataset:{sources:JSON.stringify(sources),steamAppId:/^custom-steam-([1-9]\d{0,9})$/.exec(game.slug)?.[1]}});
  };
}
