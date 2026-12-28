import { artworkStorage, saveArtwork } from "@/lib/artwork/storage";
import { NextResponse } from "next/server";
import { blobToDetachedBuffer, compressImageBuffer } from "@/lib/compressImage";
import { requireAdminSession } from "@/lib/requireAdmin";

export async function POST(req: Request) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    if (!artworkStorage()) {
      return NextResponse.json(
        { error: "Rogly artwork storage is unavailable. You can still paste an image link." },
        { status: 503 },
      );
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "file is required" }, { status: 400 });
    }
    if (file.size > 30 * 1024 * 1024) {
      return NextResponse.json({ error: "Max file size is 30MB" }, { status: 400 });
    }
    const name = file.name.toLowerCase();
    const looksLikeImage = file.type.startsWith("image/") || /\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(name);
    if (!looksLikeImage) {
      return NextResponse.json({ error: "Only image uploads are allowed" }, { status: 400 });
    }

    const input = await blobToDetachedBuffer(file);
    let compressed;
    try {
      compressed = await compressImageBuffer(input);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid image";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    return NextResponse.json({ url: await saveArtwork(compressed) });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json(
      { error: "Could not save artwork to Rogly. Try again or use an image link." },
      { status: 502 },
    );
  }
}
