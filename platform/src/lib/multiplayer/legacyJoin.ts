import { NextResponse } from "next/server";
import { getMultiplayerSessionByCode, joinMultiplayerSession, readJoinBuild } from "./sessionManager";

/** Keep both historical response envelopes, with one atomic admission decision. */
export async function admitLegacyJoin(req: Request, code: string, slug: string) {
  const raw = await req.text();
  if (raw.length > 8192) return NextResponse.json({ error: "Invalid build" }, { status: 413 });
  let build;
  try {
    build = readJoinBuild(raw.trim() ? JSON.parse(raw) : {});
  } catch {
    build = null;
  }
  if (!build) return NextResponse.json({ error: "Invalid build" }, { status: 400 });
  const joined = await joinMultiplayerSession(code, slug, build);
  if (joined) return joined;

  // This second read only explains a denial. Never use it to authorize a write.
  const current = await getMultiplayerSessionByCode(code);
  if (!current || current.gameSlug !== slug.toLowerCase()) {
    return NextResponse.json({ error: "Room unavailable" }, { status: 404 });
  }
  const mismatch = (Object.keys(build) as (keyof typeof build)[]).some(key => build[key] !== current[key]);
  return NextResponse.json({
    error: mismatch ? "Incompatible game build" : "Room is full or unavailable",
    versionMismatch: mismatch,
  }, { status: 409 });
}
