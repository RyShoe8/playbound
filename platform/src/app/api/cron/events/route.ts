import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cronAuth";
import { runEventsCron } from "@/lib/events/cron";
import { syncHostCacheSchedule } from "@/lib/gameHost/cacheSchedule";

export const maxDuration = 60;

async function run(req: Request) {
  if (!cronAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Runs first and on its own: a Discord or reminder problem must not delay game files.
  const cache = await syncHostCacheSchedule().catch((error) => {
    console.error("[events] game file schedule failed", error instanceof Error ? error.message : error);
    return null;
  });
  try {
    const result = await runEventsCron();
    return NextResponse.json({ ok: true, ...result, cache });
  } catch (err) {
    console.error("events cron failed", err);
    return NextResponse.json({ error: "cron failed" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return run(req);
}

export async function POST(req: Request) {
  return run(req);
}
