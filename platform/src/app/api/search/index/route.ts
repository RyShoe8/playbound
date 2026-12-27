import { connection, NextResponse } from "next/server";
import { listGames } from "@/lib/catalog";
import { catalogDocuments } from "@/lib/catalogSearch";
import { listDevelopers } from "@/lib/developers";

export async function GET() {
  await connection();
  const [games, studios] = await Promise.all([
    listGames({ includeTesting: false }),
    listDevelopers(),
  ]);
  const published = games.filter(game => !game.status || game.status === "published");
  return NextResponse.json(catalogDocuments(published, studios), {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=120" },
  });
}
