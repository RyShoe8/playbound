import { NextResponse } from "next/server";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const xbox = /^custom-xbox-([a-z0-9]{12})$/i.exec(slug);
  if (xbox) {
    const id = xbox[1].toUpperCase();
    try {
      const response = await fetch(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${id}&market=US&languages=en-US`, {
        next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000),
      });
      if (response.ok) {
        const { Products } = await response.json();
        const images = Products?.find((p: { ProductId: string }) => p.ProductId === id)?.LocalizedProperties?.[0]?.Images;
        for (const purpose of ["BoxArt", "Poster", "Tile", "SuperHeroArt"]) {
          const uri = images?.find((i: { ImagePurpose: string }) => i.ImagePurpose === purpose)?.Uri;
          if (!uri) continue;
          const url = new URL(uri.startsWith("//") ? "https:" + uri : uri);
          if (url.protocol === "https:" && url.hostname === "store-images.s-microsoft.com" && !url.username && !url.password && !url.port)
            return NextResponse.redirect(url, { headers: { "Cache-Control": "public, max-age=86400" } });
        }
      }
    } catch { /* The client tries the exact-title fallback. */ }
    return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
  }
  const match = /^custom-(steam|gog)-([1-9]\d{0,15})$/.exec(slug);
  if (!match) {
    // Some stores expose an installation identity but no portable artwork URL.
    // Only accept a unique, exact storefront title match.
    const title = new URL(req.url).searchParams.get("title")?.trim();
    if (!/^custom-[a-z0-9_-]{1,153}$/i.test(slug) || !title || title.length > 256)
      return new Response(null, { status: 404 });
    const normalize = (s: string) => s.replace(/[™®]/g, "").normalize("NFKC").trim().toLowerCase();
    const lookup = new URL("https://store.steampowered.com/api/storesearch/");
    lookup.search = new URLSearchParams({ term: title, l: "english", cc: "US" }).toString();
    try {
      const res = await fetch(lookup, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000) });

      if (res.ok) {
        const items = (await res.json()).items as {id: number; name: string; type?: string}[] | undefined;
        const matches = items?.filter(i => typeof i.name === "string" && Number.isSafeInteger(i.id) &&
          i.id > 0 && normalize(i.name) === normalize(title));
        if (matches?.length === 1) return NextResponse.redirect(
          `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${matches[0].id}/header.jpg`,
          {headers: {"Cache-Control":"public, max-age=86400"}});
      }
    } catch { /* Keep the title tile when an exact artwork match is unavailable. */ }
    try {
      const query = new URLSearchParams({ query: title, limit: "10", locale: "en-US", countryCode: "US", currencyCode: "USD" });
      const response = await fetch("https://catalog.gog.com/v1/catalog?" + query, {
        next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000),
      });
      if (response.ok) {
        const { products } = await response.json();
        const games = products?.filter((p: { title?: string }) => typeof p.title === "string" && normalize(p.title) === normalize(title));
        if (games?.length === 1) {
          const url = new URL(games[0].coverHorizontal || games[0].coverVertical);
          if (url.protocol === "https:" && /^images(?:-[1-4])?\.gog-statics\.com$/.test(url.hostname) && !url.username && !url.password && !url.port)
            return NextResponse.redirect(url, { headers: { "Cache-Control": "public, max-age=86400" } });
        }
      }
    } catch { /* No usable store art. */ }
    return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=3600" } });
  }
  const [, store, id] = match;
  const headers = { "Cache-Control": "public, max-age=86400" };
  if (store === "steam") {
    // Newer assets can have a content hash between the app ID and file
    // name. Only consult the store after the client's static URLs fail.
    try {
      const result = await fetch(`https://store.steampowered.com/api/appdetails?appids=${id}&filters=basic`, {
        next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000),
      });
      if (result.ok) {
        const data = (await result.json())?.[id]?.data;
        for (const image of [data?.header_image, data?.capsule_image, data?.capsule_imagev5]) {
          if (typeof image !== "string" || !URL.canParse(image)) continue;
          const url = new URL(image);
          if (url.protocol !== "https:" || url.username || url.password || url.port ||
              !url.hostname.endsWith(".steamstatic.com") ||
              !url.pathname.startsWith(`/store_item_assets/steam/apps/${id}/`)) continue;
          return NextResponse.redirect(url, { headers });
        }
      }
    } catch { /* The other Steam CDN may still have a legacy header. */ }
    return NextResponse.redirect(
      `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
      { headers: { "Cache-Control": "public, max-age=300" } }
    );
  }
  try {
    const response = await fetch(`https://api.gog.com/products/${id}`, {
      next: { revalidate: 86400 }, signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const { images } = await response.json();
      for (const src of [images?.boxArtImage, images?.icon, images?.background, images?.logo]) {
        if (typeof src !== "string") continue;
        const url = new URL(src, "https://images.gog-statics.com");
        if (url.protocol === "https:" && ["images.gog-statics.com", "images-1.gog-statics.com", "images-2.gog-statics.com", "images-3.gog-statics.com", "images-4.gog-statics.com"].includes(url.hostname))
          return NextResponse.redirect(url, { headers });
      }
    }
  } catch { /* The library card retains its title when the store is unavailable. */ }
  return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
}
