import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";
import OwnedStoreLibrary from "@/lib/models/OwnedStoreLibrary";
import { ownedStoreSlug, type OwnedStoreGame } from "@/lib/ownedStoreGames";
import { rankGames } from "../../../../../public/library-owned/gameSearch.mjs";

type Item = { title: string; slug: string };
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

// Separate from the CDN-cached public suggestions. Read only saved titles and
// identifiers, without syncing stores or loading the user's achievement history.
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 100);
  if (q.length < 3) return NextResponse.json({ games: [] }, { headers });
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) return NextResponse.json({ games: [] }, { headers });

  await dbConnect();
  const [devices, stores] = await Promise.all([
    ImportedDeviceLibrary.find({ userId }).select("games.slug games.title -_id").lean<{ games: Item[] }[]>(),
    OwnedStoreLibrary.find({ userId, libraryOff: { $ne: true } })
      .select("games.title games.id games.store -_id").lean<{ games: OwnedStoreGame[] }[]>(),
  ]);
  const candidates = devices.flatMap(row => row.games ?? []);
  for (const row of stores) {
    for (const game of row.games ?? []) {
      if (game.title && game.store && game.id) candidates.push({ title: game.title, slug: ownedStoreSlug(game) });
    }
  }
  const seen = new Set<string>();
  const games = [];
  for (const { title, slug } of rankGames(candidates, q, { titlesOnly: true })) {
    if (!title || !slug || seen.has(slug)) continue;
    seen.add(slug);
    games.push({ title, slug, genre: "Your library" });
    if (games.length === 4) break;
  }
  return NextResponse.json({ games }, { headers });
}
