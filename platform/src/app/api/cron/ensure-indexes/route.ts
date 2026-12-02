import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import "@/lib/models/allModels";
import { maintainIndexes } from "@/lib/indexMaintenance";
import { cronAuthorized } from "@/lib/cronAuth";

export const maxDuration = 300;

/**
 * Check declarations hourly so new indexes still land within an hour of deployment.
 * Unchanged declarations need only one checkpoint read; full drift checks run daily.
 * Failed/partial checks retry next hour. Never drops indexes or runs on page requests.
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await dbConnect();
    const result = await maintainIndexes(Object.values(mongoose.models));
    return NextResponse.json(result, { status: "failed" in result && result.failed.length ? 207 : 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[indexes] cron failed: ${message}`);
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 503 });
  }
}
