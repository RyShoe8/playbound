import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { getSchedule, saveSchedule } from "@/lib/dedicatedHosting/schedule";

type Ctx = { params: Promise<{ id: string }> };

/** GET — the Maintenance tab: scheduled tasks, daily world backups and the owner's alerts. */
export async function GET(req: Request, ctx: Ctx) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await getSchedule(userId, (await ctx.params).id);
  return NextResponse.json(result, { status: result.status, headers: { "cache-control": "no-store" } });
}

/** PUT — any of { timeZone, tasks }, { worldBackups: { automatic } } and { alerts: { enabled, email } }. */
export async function PUT(req: Request, ctx: Ctx) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await saveSchedule(userId, (await ctx.params).id, await req.json().catch(() => null));
  return NextResponse.json(result, { status: "error" in result ? result.status : 200 });
}
