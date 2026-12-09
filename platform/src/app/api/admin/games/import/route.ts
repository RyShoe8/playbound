import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/requireAdmin";
import { importGameFromUrl, importSchema } from "@/lib/gameImport.server";

export async function POST(req: Request) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    const { url } = importSchema.parse(await req.json());
    return NextResponse.json(await importGameFromUrl(url));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid URL" }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Import failed";
    console.error("Game import error:", err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
