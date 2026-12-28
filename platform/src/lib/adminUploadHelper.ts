export interface UploadAdminMediaOptions {
  slug: string;
  kind?: string;
  prefix?: "games" | "mods" | "editions" | "gear" | "uploads";
}

// Vercel functions accept up to 4.5 MB including the multipart envelope.
// Only shrink larger sources in the browser. Small originals get one WebP encode on the server.
const BODY_LIMIT = 4 * 1024 * 1024;
const IMAGE_MAX_EDGE = 2560;
const WEBP_QUALITY = 0.82;
// Animated and vector formats would lose what makes them what they are.
const SKIP_COMPRESSION = new Set(["image/gif", "image/svg+xml"]);

async function compressImageInBrowser(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || SKIP_COMPRESSION.has(file.type)) return file;
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", WEBP_QUALITY),
    );
    if (!blob || blob.type !== "image/webp") return file;
    if (blob.size >= file.size && scale === 1) return file;
    const base = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${base}.webp`, { type: "image/webp" });
  } catch {
    return file;
  }
}

export async function uploadAdminMediaFile(original: File, opts: UploadAdminMediaOptions): Promise<string> {
  const file = original.size > BODY_LIMIT ? await compressImageInBrowser(original) : original;
  if (file.size > BODY_LIMIT)
    throw new Error("This image is too large to send. Use an image under 4 MB or paste its URL.");
  const body = new FormData();
  body.set("file", file);
  body.set("slug", opts.slug);
  body.set("kind", opts.kind || "shot");

  const res = await fetch("/api/admin/games/upload", { method: "POST", body });
  const raw = await res.text().catch(() => "");
  let data: { url?: string; error?: string } | null = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 413) {
      throw new Error(
        `File is too large (${(file.size / (1024 * 1024)).toFixed(1)}MB). Please upload a file under 4MB.`,
      );
    }
    throw new Error(
      data?.error ??
        (raw ? `${res.status} ${res.statusText}: ${raw.slice(0, 200)}` : `${res.status} ${res.statusText}`),
    );
  }

  if (!data?.url || typeof data.url !== "string") {
    throw new Error("Upload succeeded but no image URL was returned.");
  }

  return data.url;
}
