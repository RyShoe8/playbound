import { guideFields } from "@/lib/guidePost";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import GuidePost from "@/lib/models/GuidePost";
import { getGame } from "@/lib/catalog";
import { getEditionBySlug } from "@/lib/editions";

const guideSchema = guideFields.extend({
  editionSlug: z.string().trim().max(80).nullish(),
});

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = await getGame(slug);
  if (!game) {
    return NextResponse.json({ error: "Unknown game" }, { status: 404 });
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to publish a guide" }, { status: 401 });
  }

  try {
    const { editionSlug: rawEdition, guideId, ...body } = guideSchema.parse(await req.json());
    const editionSlug = rawEdition || null;

    if (editionSlug) {
      const edition = await getEditionBySlug(game, editionSlug);
      if (!edition) {
        return NextResponse.json({ error: "Unknown edition" }, { status: 400 });
      }
    }

    await dbConnect();
    const target = { gameSlug: slug, modSlug: null, editionSlug, userId: session.user.id };
    if (guideId) {
      const result = await GuidePost.updateOne({ ...target, _id: guideId },
        { $set: { ...body, editedAt: new Date() } }, { runValidators: true });
      if (!result.matchedCount) return NextResponse.json({ error: "Guide not found for this account." }, { status: 404 });
    } else {
      await GuidePost.create({ ...target, username: session.user.username, ...body });
    }


    revalidatePath(`/games/${slug}`);
    if (editionSlug) {
      revalidatePath(`/games/${slug}/editions/${editionSlug}`);
    }

    return NextResponse.json({ success: true }, { status: guideId ? 200 : 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("Guide creation error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
