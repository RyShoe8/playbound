import { revalidatePath } from "next/cache";
import { guideFields } from "@/lib/guidePost";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import GuidePost from "@/lib/models/GuidePost";
import { getMod } from "@/lib/mods";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const mod = await getMod(slug);
  if (!mod) {
    return NextResponse.json({ error: "Unknown mod" }, { status: 404 });
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to publish a guide" }, { status: 401 });
  }

  try {
    const { guideId, ...body } = guideFields.parse(await req.json());
    await dbConnect();
    const target = { gameSlug: mod.baseGameSlug, modSlug: slug, userId: session.user.id };
    if (guideId) {
      const result = await GuidePost.updateOne({ ...target, _id: guideId },
        { $set: { ...body, editedAt: new Date() } }, { runValidators: true });
      if (!result.matchedCount) return NextResponse.json({ error: "Guide not found for this account." }, { status: 404 });
    } else {
      await GuidePost.create({ ...target, username: session.user.username, ...body });
    }
    revalidatePath(`/mods/${slug}`);

    return NextResponse.json({ success: true }, { status: guideId ? 200 : 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("Mod guide creation error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
