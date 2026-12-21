import {privateRecipe} from "@/lib/multiPass/recipe";
import {mayPlay} from "@/lib/multiPass/access";
import {getFriendsUserId} from "@/lib/friendsAuth";
import { NextResponse } from "next/server";
import { installerRecipeForClient } from "@/lib/launcherRecipeCompatibility";
import { getGame } from "@/lib/catalog";
import { launcherInstallBySlug } from "@/lib/data/launcherInstall";
import {
  defaultLauncherInstallForWebsite,
  isPcInstallCandidate,
  toLauncherCatalogEntry,
  type LauncherInstall,
} from "@/lib/launcherInstall";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import { getMultiplayerAdapter } from "@/lib/multiplayer/adapters";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const includeTesting = await requestIncludesTesting(req);
  const origin = new URL(req.url).origin || "https://playbound.club";
  const game = await getGame(slug, { includeTesting });
  if (!game) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if(game.multiPassExclusive && !await mayPlay(await getFriendsUserId(req),game.slug))
    return NextResponse.json({error:"This game requires Multi Pass or ownership."},{status:403,headers:{"Cache-Control":"private, no-store"}});
  if (!isPcInstallCandidate(game)) {
    return NextResponse.json({ error: "Not a launcher-installable title" }, { status: 404 });
  }

  const recipe: LauncherInstall =
    game.launcherInstall ||
    launcherInstallBySlug[game.slug] ||
    defaultLauncherInstallForWebsite(game.website);

  if (!recipe.enabled) {
    return NextResponse.json({ error: "Launcher install disabled" }, { status: 404 });
  }

  const entry = toLauncherCatalogEntry({
    slug: game.slug,
    title: game.title,
    tagline: game.tagline,
    sizeMB: game.sizeMB,
    art: game.art,
    launcherInstall: game.multiPassExclusive ? privateRecipe(recipe,origin,game.slug) : installerRecipeForClient(recipe, req),
    coverImage: game.coverImage,
    genres: game.genres,
    tags: game.tags,
    launchMethods: game.launchMethods,
    origin,
  });

  return NextResponse.json(
    {
      ...entry,
      multiPassExclusive:!!game.multiPassExclusive,
      hostLaunch: getMultiplayerAdapter(game.slug)?.host ?? null,
      status: game.status || "published",
      testing: game.status === "testing" || game.status === "ready",
    },
    {
      headers: {
        "Cache-Control": game.multiPassExclusive || includeTesting
          ? "private, no-store"
          : "public, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}
