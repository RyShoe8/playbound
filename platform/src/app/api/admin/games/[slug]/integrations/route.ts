import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { revalidateCatalog } from "@/lib/revalidateCatalog";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { firstZodErrorMessage } from "@/lib/zodError";
import { catalogIntegrationsSchema } from "@/lib/integrations/catalogConfig";
import { invalidateCatalogIntegrations } from "@/lib/integrations/overlay";

/**
 * A game's `integrations` block (multiplayer, party, couch, server, player
 * counter wiring), edited on its own like controls next door: one path is
 * $set, so a stale full-form save can never overwrite it and vice versa.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;
    const { slug } = await params;
    const body = z.object({ integrations: catalogIntegrationsSchema.nullable() }).parse(await req.json());

    await dbConnect();
    const update = body.integrations && Object.keys(body.integrations).length
      ? { $set: { integrations: body.integrations, adminUpdatedAt: new Date() } }
      : { $unset: { integrations: "" }, $set: { adminUpdatedAt: new Date() } };
    const doc = await CatalogGame.findOneAndUpdate({ slug }, update, {
      returnDocument: "after",
      projection: { slug: 1, integrations: 1 },
    }).lean<{ slug: string; integrations?: unknown }>();
    if (!doc) return NextResponse.json({ error: "Game not found" }, { status: 404 });

    invalidateCatalogIntegrations();
    revalidateCatalog([slug]);
    return NextResponse.json({ success: true, slug: doc.slug, integrations: doc.integrations ?? null });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: firstZodErrorMessage(err) }, { status: 400 });
    }
    console.error("Admin integrations update error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { error } = await requireAdminViewSession();
    if (error) return error;
    const { slug } = await params;
    await dbConnect();
    const doc = await CatalogGame.findOne({ slug }, { slug: 1, integrations: 1 }).lean<{ slug: string; integrations?: unknown }>();
    if (!doc) return NextResponse.json({ error: "Game not found" }, { status: 404 });
    return NextResponse.json({ slug: doc.slug, integrations: doc.integrations ?? null });
  } catch (err) {
    console.error("Admin integrations read error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
