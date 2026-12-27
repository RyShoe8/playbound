import { NextResponse } from "next/server";
import { getEditionBySlug } from "@/lib/editions";
import { getGame } from "@/lib/catalog";
import { fetchGithubReleases } from "@/lib/github";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";

/**
 * GET /api/launcher/games/[slug]/releases
 * GitHub releases when the game has a githubRepo; otherwise empty list.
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

    const requested=new URL(req.url).searchParams.get("edition");
    if(requested!==null){
      const edition=await getEditionBySlug(game,requested,{includeHidden:includeTesting});
      if(!edition)return NextResponse.json({error:"Edition not found"},{status:404});
      const releases=(edition.patchNotes??[]).map(n=>({name:n.title||n.version,tag:n.version,body:n.body,publishedAt:n.date,url:n.url}));
      return NextResponse.json({githubRepo:null,releases},{headers:{"Cache-Control":includeTesting?"private, no-store":"public, s-maxage=300"}});
    }
    const releases = game.githubRepo ? await fetchGithubReleases(game.githubRepo, 10) : [];

    return NextResponse.json(
      { githubRepo: game.githubRepo || null, releases },
      {
        headers: {
          "Cache-Control": includeTesting
            ? "private, no-store"
            : "public, s-maxage=300, stale-while-revalidate=900",
        },
      }
    );
  } catch (err) {
    console.error("launcher releases error:", err);
    return NextResponse.json({ error: "Failed to load releases" }, { status: 500 });
  }
}
