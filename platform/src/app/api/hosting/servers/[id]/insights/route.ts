import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { getInsights, saveInsights } from "@/lib/dedicatedHosting/playerHistory";

type Ctx = { params: Promise<{ id: string }> };

/** GET — 30 days of player history, for servers that turned it on. */
export async function GET(req: Request, ctx: Ctx) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await getInsights(userId, (await ctx.params).id);
  return NextResponse.json(result, { status: result.status, headers: { "cache-control": "no-store" } });
}

/** PUT — { enabled }. Turning it off deletes the history. */
export async function PUT(req: Request, ctx: Ctx) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
  const result = await saveInsights(userId, (await ctx.params).id, body?.enabled);
  return NextResponse.json(result, { status: "error" in result ? result.status : 200 });
}
