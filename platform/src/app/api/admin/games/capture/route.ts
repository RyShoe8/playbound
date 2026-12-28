import { artworkStorage, saveArtwork } from "@/lib/artwork/storage";
import { NextResponse } from "next/server";
import { z } from "zod";
import { blobToDetachedBuffer, compressImageBuffer } from "@/lib/compressImage";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";

const schema = z.object({
  url: z.string().trim().url().max(500),
  slug: z.string().trim().max(80).optional(),
});

export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  return NextResponse.json({
    available: Boolean(process.env.MICROLINK_API_KEY && artworkStorage()),
    microlink: Boolean(process.env.MICROLINK_API_KEY),
    storage: Boolean(artworkStorage()),
  });
}

export async function POST(req: Request) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    if (!process.env.MICROLINK_API_KEY) {
      return NextResponse.json(
        { error: "MICROLINK_API_KEY is not configured — use Fetch from website or Upload instead" },
        { status: 503 }
      );
    }
    if (!artworkStorage()) {
      return NextResponse.json(
        { error: "Rogly artwork storage is unavailable. You can still paste an image link." },
        { status: 503 }
      );
    }

    const { url } = schema.parse(await req.json());
    const api = new URL("https://api.microlink.io");
    api.searchParams.set("url", url);
    api.searchParams.set("screenshot", "true");
    api.searchParams.set("meta", "false");
    api.searchParams.set("embed", "screenshot.url");

    const res = await fetch(api.toString(), {
      headers: {
        "x-api-key": process.env.MICROLINK_API_KEY,
        "user-agent": "PlayBoundAdmin/1.0",
      },
      next: { revalidate: 0 },
    });
    const data = (await res.json().catch(() => null)) as {
      status?: string;
      data?: { screenshot?: { url?: string } };
      message?: string;
    } | null;

    const shotUrl = data?.data?.screenshot?.url;
    if (!res.ok || !shotUrl) {
      return NextResponse.json(
        { error: data?.message || "Microlink could not capture a screenshot" },
        { status: 502 }
      );
    }

    const imgRes = await fetch(shotUrl);
    if (!imgRes.ok) {
      return NextResponse.json({ error: "Failed to download captured screenshot" }, { status: 502 });
    }
    const bytes = await blobToDetachedBuffer(await imgRes.blob());
    let compressed;
    try {
      compressed = await compressImageBuffer(bytes);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid capture image";
      return NextResponse.json({ error: message }, { status: 502 });
    }
    return NextResponse.json({ url: await saveArtwork(compressed) });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid" }, { status: 400 });
    }
    console.error("Capture error:", err);
    return NextResponse.json({ error: "Capture failed" }, { status: 500 });
  }
}
