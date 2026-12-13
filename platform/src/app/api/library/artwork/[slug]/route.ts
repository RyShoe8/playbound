import { NextResponse } from "next/server";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const match = /^custom-(steam|gog)-([1-9]\d{0,15})$/.exec(slug);
  if (!match) {
    // Some stores expose an installation identity but no portable artwork URL.
    // Only accept a unique, exact storefront title match.
    const title = new URL(req.url).searchParams.get("title")?.trim();
    if (!/^custom-(epic|xbox|flatpak)-[a-z0-9_-]{1,145}$/i.test(slug) || !title || title.length > 256)
      return new Response(null, { status: 404 });
    const lookup = new URL("https://store.steampowered.com/api/storesearch/");
    lookup.search = new URLSearchParams({ term: title, l: "english", cc: "US" }).toString();
    try {
      const res = await fetch(lookup, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000) });
      const normalize = (s: string) => s.replace(/[™®]/g, "").normalize("NFKC").trim().toLowerCase();
      if (res.ok) {
        const items = (await res.json()).items as {id: number; name: string; type?: string}[] | undefined;
        const matches = items?.filter(i => typeof i.name === "string" && Number.isSafeInteger(i.id) &&
          i.id > 0 && normalize(i.name) === normalize(title));
        if (matches?.length === 1) return NextResponse.redirect(
          `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${matches[0].id}/header.jpg`,
          {headers: {"Cache-Control":"public, max-age=86400"}});
      }
    } catch { /* Keep the title tile when an exact artwork match is unavailable. */ }
    return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=3600" } });
  }
  const [, store, id] = match;
  const headers = { "Cache-Control": "public, max-age=86400" };
  if (store === "steam") return NextResponse.redirect(
    `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`, { headers }
  );
  try {
    const response = await fetch(`https://api.gog.com/products/${id}`, {
      next: { revalidate: 86400 }, signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const { images } = await response.json();
      for (const src of [images?.boxArtImage, images?.background, images?.logo]) {
        if (typeof src !== "string") continue;
        const url = new URL(src, "https://images.gog-statics.com");
        if (url.protocol === "https:" && ["images.gog-statics.com", "images-1.gog-statics.com", "images-2.gog-statics.com", "images-3.gog-statics.com", "images-4.gog-statics.com"].includes(url.hostname))
          return NextResponse.redirect(url, { headers });
      }
    }
  } catch { /* The library card retains its title when the store is unavailable. */ }
  return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
}
