import { editionLayout } from "@/lib/artwork/intake";
import { editionConflict } from "@/lib/editionCreation";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { zodFieldError } from "@/lib/zodFieldError";
import { z } from "zod";
import dbConnect from "@/lib/db";
import EditionModel from "@/lib/models/Edition";
import CatalogGame from "@/lib/models/CatalogGame";
import { editionPayloadSchema } from "@/lib/editionPayload";
import { requireAdminSession } from "@/lib/requireAdmin";
import { notifyCatalogItemAssigned, resolveGameOwnerUserId } from "@/lib/gameOwnerAssignment";
import { getGame, listGamesForJoin } from "@/lib/catalog";
import { externalPrerequisite } from "@/lib/editionInstalled";
import { searchEditions } from "@/lib/editions";

/**
 * GET /api/editions?q=turtle
 *
 * Edition search, used by site search and available to clients. Hidden
 * editions are never returned.
 */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams.get("q") ?? "";
    if (!q.trim()) return NextResponse.json({ editions: [] });
    const games = await listGamesForJoin({ includeTesting: false });
    const editions = await searchEditions(q, 20, games.map((game) => game.slug));
    return NextResponse.json({ editions });
  } catch (err) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(err);
    console.error("Search editions error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** POST /api/editions — create an edition. Admin only. */
export async function POST(req: Request) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    const body = editionPayloadSchema.parse(await req.json());
    await dbConnect();
    const required = externalPrerequisite(body);
    if (required && !await CatalogGame.exists({ slug: required })) {
      return NextResponse.json({ error: "Unknown required game: " + required }, { status: 400 });
    }
    const ownerUserId = await resolveGameOwnerUserId(body.ownerUserId ?? null);
    if (body.ownerUserId && !ownerUserId) return NextResponse.json({ error: "No user with that username or email" }, { status: 400 });

    // The parent game must exist, or the edition would be unreachable: every
    // edition URL is nested under a game page.
    const game = await getGame(body.gameSlug, { includeUnpublished: true });
    if (!game) {
      return NextResponse.json({ error: `Unknown game slug: ${body.gameSlug}` }, { status: 400 });
    }

    const conflict = editionConflict(game, body);
    if (conflict) return NextResponse.json({ error: conflict }, { status: 400 });

    const clash = await EditionModel.findOne({
      gameSlug: body.gameSlug,
      slug: body.slug,
    }).lean();
    if (clash) {
      return NextResponse.json(
        { error: `That game already has an edition with the slug "${body.slug}".` },
        { status: 409 }
      );
    }

    // Resolve the real ObjectId when the game is a database row. Seed-only
    // games legitimately have none; gameSlug remains the working reference.
    const gameDoc = await CatalogGame.findOne({ slug: body.gameSlug }).select("_id").lean();
    const gameId = (gameDoc as { _id?: unknown } | null)?._id ?? null;

    const doc = await EditionModel.create({ ...body, gameId, ownerUserId, mediaLayout: body.status === "active" && body.visibility === "public" ? undefined : editionLayout(body) });
    if (ownerUserId) await notifyCatalogItemAssigned(ownerUserId, doc.name, `/developer/editions/${doc._id}/edit`, "edition");

    // Exactly one default per game.
    if (body.isDefault) {
      await EditionModel.updateMany(
        { gameSlug: body.gameSlug, _id: { $ne: doc._id } },
        { $set: { isDefault: false } }
      );
    }

    revalidateTag("editions", { expire: 0 });
    return NextResponse.json(
      { success: true, id: String(doc._id), slug: doc.slug },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: zodFieldError(err) }, { status: 400 });
    }
    console.error("Create edition error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
