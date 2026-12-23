import { display } from "@/lib/gameActivity/display";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { userFromLauncherBearer } from "@/lib/library";
import { getGame } from "@/lib/catalog";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import dbConnect from "@/lib/db";
import { readActivity } from "@/lib/gameActivity/read";
import { platformGamesForTitle } from "@/lib/gameActivity/readProfile";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const slug = params.get("game") || "";
  const zone = params.get("zone") || "UTC";
  const offset = Number(params.get("offset") || 0);
  if (!slug || slug.length > 150 || !Number.isInteger(offset) || Math.abs(offset) > 840)
    return new Response(null, { status: 400 });
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    return new Response(null, { status: 400 });
  }
  const game = await getGame(slug, { includeTesting: await requestIncludesTesting(req) });
  if (!game) return new Response(null, { status: 404 });
  await dbConnect();
  const user = req.headers.has("authorization")
    ? (await userFromLauncherBearer(req))?._id
    : (await getServerSession(authOptions))?.user?.id;
  const [activity,platformGames]=await Promise.all([
    readActivity(game.slug, user ? String(user) : null, zone, offset),
    user ? platformGamesForTitle(String(user),game.title) : [],
  ]);
  return Response.json(
    {...display(activity, zone),platformGames},
    {
      headers: { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" },
    },
  );
}
