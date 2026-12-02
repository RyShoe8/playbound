import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cronAuth";
import { refreshTelemetryDaySummaries } from "@/lib/telemetry/dailyCounts";

export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await refreshTelemetryDaySummaries());
  } catch (error) {
    console.error("[telemetry-summaries] refresh failed", error);
    return NextResponse.json({ error: "Summary refresh failed" }, { status: 503 });
  }
}
