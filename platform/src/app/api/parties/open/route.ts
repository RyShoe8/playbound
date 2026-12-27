import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { listOpenPublicParties } from "@/lib/playTogether/party";

/** GET /api/parties/open — public joinable parties. No auth required. */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const raw = Number(url.searchParams.get("limit"));
    const limit = Number.isFinite(raw) && raw > 0 ? raw : 50;
    const game = url.searchParams.get("game");
    const edition = url.searchParams.get("edition") || undefined;
    const parties = await listOpenPublicParties(limit, game ? {game, edition} : undefined);
    return NextResponse.json({ parties });
  } catch (err) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(err);
    console.error("GET /api/parties/open failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
