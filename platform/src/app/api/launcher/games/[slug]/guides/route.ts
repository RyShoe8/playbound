import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getEditionBySlug } from "@/lib/editions";
import { editionScopedUgcFilter } from "@/lib/ugcTarget";
import { resolvedGameUgcFilter } from "@/lib/gameUgcScope";
import { getGame } from "@/lib/catalog";
import dbConnect from "@/lib/db";
import GuidePost from "@/lib/models/GuidePost";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";

/**
 * GET /api/launcher/games/[slug]/guides
 * Lightweight guide list — open the site guide tab for full reading/writing.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const includeTesting = await requestIncludesTesting(req);
    const game = await getGame(slug, { includeTesting });
    if (!game) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const requested = new URL(req.url).searchParams.get("edition");
    const edition = requested===null ? null : await getEditionBySlug(game,requested,{includeHidden:includeTesting});
    if(requested!==null && !edition)return NextResponse.json({error:"Edition not found"},{status:404});
    const path = "/games/"+encodeURIComponent(slug)+(edition?"/editions/"+encodeURIComponent(edition.slug):"");
    await dbConnect();
    const docs = await GuidePost.find({ gameSlug: slug, ...(edition ? editionScopedUgcFilter(edition.slug) : await resolvedGameUgcFilter(slug)) })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const origin = new URL(req.url).origin || "https://playbound.club";
    const guides = docs.map((g) => ({
      id: String(g._id),
      title: g.title,
      username: g.username,
      createdAt: g.createdAt instanceof Date ? g.createdAt.toISOString() : String(g.createdAt),
      editedAt: g.editedAt || null,
      body: String(g.body || ""),
      excerpt: String(g.body || "").slice(0, 280),
      url: `${origin}${path}?tab=guides`,
    }));

    return NextResponse.json(
      { guides },
      {
        headers: {
          "Cache-Control": includeTesting
            ? "private, no-store"
            : "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (err) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(err);
    console.error("launcher guides error:", err);
    return NextResponse.json({ error: "Failed to load guides" }, { status: 500 });
  }
}
