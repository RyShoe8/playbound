import { getServerSession } from "next-auth/next";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { partyGamesForViewer } from "@/lib/multiplayer/partyGames.server";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Sign in first" }, { status: 401, headers });
  return NextResponse.json(await partyGamesForViewer(), { headers });
}
