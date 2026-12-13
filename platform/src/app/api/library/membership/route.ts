import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import LibraryEntry from "@/lib/models/LibraryEntry";

/**
 * Which games and editions are in the signed-in player's library, as slugs.
 *
 * Game cards use this to say "In Library" instead of a price or "Free". The
 * full GET /api/library resolves catalog entries for every row; cards only
 * need membership, so this reads two fields and nothing else.
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ games: [], editions: {} }, { headers: { "Cache-Control": "private, no-store" } });
  }
  try {
    await dbConnect();
    const rows = await LibraryEntry.find({
      userId,
      $or: [{ installed: true }, { saved: true }, { "savedEditions.0": { $exists: true } }],
    })
      .select("gameSlug installed saved editionSlug installedEditions savedEditions -_id")
      .lean<
        {
          gameSlug: string;
          installed?: boolean;
          saved?: boolean;
          editionSlug?: string | null;
          installedEditions?: string[];
          savedEditions?: string[];
        }[]
      >();
    const games = new Set<string>();
    const editions: Record<string, string[]> = {};
    for (const row of rows) {
      const slug = String(row.gameSlug);
      if (row.installed || row.saved) games.add(slug);
      const eds = new Set<string>([
        ...(editions[slug] || []),
        ...(row.savedEditions || []).map(String),
        ...(row.installed ? (row.installedEditions || []).map(String) : []),
        ...(row.installed && row.editionSlug ? [String(row.editionSlug)] : []),
      ]);
      if (eds.size) editions[slug] = [...eds];
    }
    return NextResponse.json(
      { games: [...games], editions },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Library membership error:", error);
    return NextResponse.json({ games: [], editions: {} }, { status: 500 });
  }
}
