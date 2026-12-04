import { NextResponse } from "next/server";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { migratePage, probeSaveStorage, storageStatus } from "@/lib/saves/migration";

export const maxDuration = 300;
export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  try { return NextResponse.json(await storageStatus()); }
  catch (err) { return failed(err); }
}
function failed(err: unknown) {
  // Never return storage URLs, keys, user identifiers or SDK credential details.
  const code = (err as { name?: string }).name ?? "StorageError";
  const { stage, status } = err as { stage?: string; status?: number };
  console.error("[cloud-save-storage] operation failed", { code, stage, status });
  return NextResponse.json({ error: "Storage operation failed; source saves were retained.", code, stage, status }, { status: 502 });
}
export async function POST(req: Request) {
  const { error } = await requireAdminSession();
  if (error) return error;
  if (req.headers.get("origin") !== new URL(req.url).origin) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const body = await req.json();
    if (body.action === "probe") return NextResponse.json(await probeSaveStorage());
    if (body.action !== "migrate" || (body.cursor !== undefined && (typeof body.cursor !== "string" || body.cursor.length > 4096))) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    return NextResponse.json(await migratePage(body.cursor));
  } catch (err) { return failed(err); }
}
