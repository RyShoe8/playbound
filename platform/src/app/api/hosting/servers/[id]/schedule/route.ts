import { after, NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { getSchedule, requestWipe, saveSchedule } from "@/lib/dedicatedHosting/schedule";

/** A wipe stops the server, copies its world and starts it again. */
export const maxDuration = 300;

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

/** POST — { action: "wipe", blueprints, nextMap }. Answers at once; GET shows how it went. */
export async function POST(req: Request, ctx: Ctx) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await requestWipe(userId, (await ctx.params).id, await req.json().catch(() => null));
  if ("error" in result) return NextResponse.json(result, { status: result.status });
  after(result.finish);
  return NextResponse.json({ ok: true }, { status: 202 });
}
