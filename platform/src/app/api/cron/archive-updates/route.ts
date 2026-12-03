import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cronAuth";
import dbConnect from "@/lib/db";
import { processArchiveUpdates } from "@/lib/mirrors/archiveUpdates";

export const maxDuration = 120;
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await dbConnect();
  return NextResponse.json(await processArchiveUpdates());
}
