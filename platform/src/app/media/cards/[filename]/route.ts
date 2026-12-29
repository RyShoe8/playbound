import sharp from "sharp";
import sources from "../../../../lib/artwork/cards.json";
import gallery from "../../../../lib/artwork/galleryFiles.json";

const files = new Map<string, { url: string; size: number }>();
for (const [id, url] of Object.entries(sources)) files.set(id + ".webp", { url, size: 640 });
for (const [id, url] of Object.entries(gallery)) {
  files.set(id + ".webp", { url, size: 640 });
  files.set(id + ".full.webp", { url, size: 1280 });
}
const limit = 8 * 1024 * 1024;

function unavailable(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

// Fixed, reviewed inputs only. Neither request headers nor query parameters
// are forwarded to the project site. A failed card falls back to its cover.
export async function GET(request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const file = files.get((await params).filename);
  if (!file || new URL(request.url).search) return unavailable(404);
  const { url, size } = file;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: "error", cache: "no-store" });
    const type = response.headers.get("content-type")?.split(";")[0].trim();
    if (!response.ok || !response.body || !type || !/^image\/(png|jpeg|webp|avif)$/.test(type) ||
        Number(response.headers.get("content-length")) > limit) return unavailable(502);
    const reader = response.body.getReader();
    let length = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) return unavailable(502);
      chunks.push(value);
    }
    const image = sharp(Buffer.concat(chunks), { limitInputPixels: 16_000_000 });
    const { format } = await image.metadata();
    if (!["jpeg", "png", "webp", "heif"].includes(format ?? "")) return unavailable(502);
    const result = await image.rotate().resize(size, size, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: size === 640 ? 78 : 88 }).toBuffer();
    return new Response(new Uint8Array(result), { headers: {
      "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return unavailable(502);
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}
