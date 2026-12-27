import { NextResponse } from "next/server";
import { rankGames } from "../../../../../public/library-owned/gameSearch.mjs";
import { listGames } from "@/lib/catalog";

/** Up to six published games for the box in the header. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
  const games = q.length < 2 ? [] : rankGames(await listGames({ includeTesting: false }), q).slice(0, 6)
    .map(({ slug, title, genres }) => ({ slug, title, genre: genres?.[0] || "" }));
  return NextResponse.json({ games }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=600" } });
}
