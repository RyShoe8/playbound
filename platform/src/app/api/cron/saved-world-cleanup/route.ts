import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import { cronAuthorized } from "@/lib/cronAuth";
import { getPlatformLimits } from "@/lib/entitlements/pool";
import { clearOldCopies } from "@/lib/selfHosted/worldCopies";
import { deleteUnusedSavedWorlds } from "@/lib/savedWorlds";

export const maxDuration = 60;

/**
 * GET /api/cron/saved-world-cleanup — daily.
 *
 * Deletes worlds kept from parties on a hosting plan once nobody has played
 * them for the admin's retention window (30 days by default). Players are
 * told this when they choose to save.
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await dbConnect();
    const limits = await getPlatformLimits();
    const deleted = await deleteUnusedSavedWorlds(limits.savedWorldRetentionDays);
    const copies = await clearOldCopies();
    return NextResponse.json({ deleted, copies, retentionDays: limits.savedWorldRetentionDays });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[saved-worlds] cleanup failed: ${message}`);
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
