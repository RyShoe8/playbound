import { createHash } from "node:crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import type { CompressedImage } from "@/lib/compressImage";
import { s3ArchiveClient, s3ArchiveConfig } from "@/lib/mirrors/s3Archive";
import { SITE_URL } from "@/lib/site";

// The rest of this bucket is private. The public reader only accepts a WebP
// digest, never a bucket name, arbitrary object key or remote URL.
const prefix = "playbound/artwork/v1/";
const cache = "public, max-age=31536000, immutable";
const maxBytes = 4 * 1024 * 1024;

export function artworkStorage() {
  const config = s3ArchiveConfig();
  return config?.endpoint === "https://s3.rogly.net" && config.bucket === "playbound" ? config : null;
}

export async function saveArtwork({ buffer, contentType }: CompressedImage) {
  const config = artworkStorage();
  if (!config) throw new Error("Rogly artwork storage is unavailable");
  if (!buffer.length || buffer.length > maxBytes || contentType !== "image/webp") {
    throw new Error("Use a smaller image. Compressed artwork must be at most 4 MB.");
  }
  const filename = createHash("sha256").update(buffer).digest("hex") + ".webp";
  const s3 = s3ArchiveClient(config);
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: prefix + filename,
        Body: buffer,
        ContentType: contentType,
        CacheControl: cache,
      }),
    );
    return SITE_URL + "/media/artwork/" + filename;
  } finally {
    s3.destroy();
  }
}

export async function readArtwork(filename: string) {
  const unavailable = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (!/^[a-f0-9]{64}\.webp$/.test(filename)) return unavailable(404);
  const config = artworkStorage();
  if (!config) return unavailable(503);
  const s3 = s3ArchiveClient(config);
  try {
    const result = await s3.send(new GetObjectCommand({ Bucket: config.bucket, Key: prefix + filename }));
    if (
      !result.Body ||
      !result.ContentLength ||
      result.ContentLength > maxBytes ||
      result.ContentType !== "image/webp"
    ) {
      return unavailable(502);
    }
    const bytes = await result.Body.transformToByteArray();
    if (createHash("sha256").update(bytes).digest("hex") + ".webp" !== filename) return unavailable(502);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/webp",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": cache,
      },
    });
  } catch (error) {
    return unavailable(
      (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404 ? 404 : 502,
    );
  } finally {
    s3.destroy();
  }
}
