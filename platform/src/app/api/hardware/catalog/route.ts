import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import { listGames } from "@/lib/catalog";
import { listEditionsForGames } from "@/lib/editions";
import { isBaseGameEditionRow } from "@/lib/editionRedirects";
import { externalPrerequisite } from "@/lib/editionInstalled";
import { hardwareForRatings } from "@/lib/hardware/hardwareForRatings";
import { forComputer, checkDisplay } from "@/lib/hardware/display";
import { effectiveHardwareRequirements, evaluateCompatibility, parseFreeTextRequirementsBlock } from "@/lib/hardware";
import dbConnect from "@/lib/db";

const headers = { "Cache-Control": "private, no-store" };

// One request when the filter is first used. Never send a full PC profile or
// emit a compatibility_checked event for every title in the catalog.
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const mode = params.get("mode");
  if (mode !== "games" && mode !== "editions") {
    return NextResponse.json({ error: "Invalid catalog" }, { status: 400, headers });
  }
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ hasProfile: false }, { headers });
  await dbConnect();
  const user = await hardwareForRatings(userId, params.get("deviceId")?.trim() || null);
  if (!user) return NextResponse.json({ hasProfile: false }, { headers });

  const games = await listGames({ includeTesting: await requestIncludesTesting(req) });
  const editions = mode === "editions" ? await listEditionsForGames(games, { includeInactive: false }) : null;
  const ratings: Record<string, string> = Object.create(null);
  for (const game of games) {
    const base = forComputer(game.hardwareRequirements || parseFreeTextRequirementsBlock(game.systemRequirements),
      game.systemRequirements, user.osFamily);
    if (!editions) {
      ratings[game.slug] = checkDisplay(evaluateCompatibility(user, effectiveHardwareRequirements(base))).rating.name;
      continue;
    }
    for (const ed of editions.get(game.slug) || []) {
      if (ed.virtual || isBaseGameEditionRow(ed) || ed.visibility !== "public" || ed.status !== "active") continue;
      const extra = forComputer(ed.hardwareRequirements || parseFreeTextRequirementsBlock(ed.requirements),
        ed.requirements, user.osFamily);
      const requirements = effectiveHardwareRequirements(externalPrerequisite(ed) ? null : base, extra);
      ratings[game.slug + "/editions/" + ed.slug] = checkDisplay(evaluateCompatibility(user, requirements)).rating.name;
    }
  }
  return NextResponse.json({ hasProfile: true, ratings }, { headers });
}
