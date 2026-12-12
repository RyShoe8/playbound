import { notifyGamePublished } from "@/lib/nucleasGamePublished";
import { revalidateCatalog } from "@/lib/revalidateCatalog";
import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { getGame } from "@/lib/catalog";
import { CATALOG_STATUSES, normalizeStatus, shouldStampPublishedAt, statusToPublished } from "@/lib/catalogStatus";
import { requireAdminSession } from "@/lib/requireAdmin";
import {
  requestDiscordProvision,
  hasPlayboundDiscordChannel,
} from "@/lib/discordProvision";
import { queueGameAnnouncement, deliverGameAnnouncement } from "@/lib/discordGameAnnouncement";
import { firstZodErrorMessage } from "@/lib/zodError";

const bodySchema = z.object({
  status: z.enum(CATALOG_STATUSES),
});

export const maxDuration = 180;

/**
 * Lightweight admin endpoint to update a game's catalog status directly.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    const { slug } = await params;
    const body = bodySchema.parse(await req.json());

    await dbConnect();
    const status = body.status;
    const published = statusToPublished(status);

    const previous = await CatalogGame.findOne({ slug })
      .select("status published communityLinks")
      .lean();
    const wasPublished = previous ? normalizeStatus(previous) === "published" : false;

    /*
     * Stamp the moment of publication. Without this the admin list had nothing
     * to show in its Published column and fell back to createdAt, so a game
     * imported weeks ago appeared to have been published weeks ago the instant
     * you published it.
     *
     * Only written on a transition into published — reapplying Published must
     * not make an existing game look newly released.
     */
    const set: Record<string, unknown> = { status, published, adminUpdatedAt: new Date() };
    if (shouldStampPublishedAt(previous, status)) set.publishedAt = new Date();

    let doc = await CatalogGame.findOneAndUpdate(
      { slug },
      { $set: set },
      { returnDocument: "after" }
    ).lean();

    if (!doc) {
      // If it's a static seed game not yet saved to MongoDB, copy its seed and save
      const existingGame = await getGame(slug);
      if (!existingGame) {
        return NextResponse.json({ error: "Game not found" }, { status: 404 });
      }
      const created = await CatalogGame.create({
        ...existingGame,
        status,
        published,
        publishedAt: published ? new Date() : null,
        adminUpdatedAt: new Date(),
      });
      doc = created.toObject();
    }

    if (published && !wasPublished) {
      notifyGamePublished();
      await queueGameAnnouncement(doc.slug, new Date(doc.publishedAt ?? Date.now()));
    }
    if (published && !hasPlayboundDiscordChannel(doc)) {
      await requestDiscordProvision(doc.slug);
    }
    if (published && !wasPublished) {
      await deliverGameAnnouncement(doc.slug);
    }

    try {
      revalidateCatalog([slug]);
    } catch {
      /* ignore */
    }

    return NextResponse.json({
      ok: true,
      slug,
      status: doc.status,
      published: Boolean(doc.published),
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: firstZodErrorMessage(err) }, { status: 400 });
    }
    console.error("Admin game status update error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
