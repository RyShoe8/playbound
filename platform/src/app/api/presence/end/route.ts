import { NextResponse } from "next/server";
import { getPresenceUserId } from "@/lib/presenceAuth";
import { endBrowserTab, endPresence } from "@/lib/presence/server";

export async function POST(req: Request) {
  const userId = await getPresenceUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  // Malformed tab beacons must never fall back to an account-wide exit.
  let sessionId: string | null = null;
  let tabOnly = false;
  try {
    const raw = await req.text();
    const data = raw ? JSON.parse(raw) : {};
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        ("scope" in data && data.scope !== "tab") ||
        (data.sessionId != null && (typeof data.sessionId !== "string" ||
          !data.sessionId.trim() || data.sessionId.length > 100))) {
      throw new Error("Bad session");
    }
    tabOnly = data.scope === "tab";
    sessionId = data.sessionId ?? null;
  } catch {
    return NextResponse.json({ error: "Invalid presence request" }, { status: 400 });
  }

  try {
    if (tabOnly) {
      if (!sessionId) return NextResponse.json({ error: "Missing tab session" }, { status: 400 });
      await endBrowserTab(userId, sessionId);
      return NextResponse.json({ ok: true });
    }
    await endPresence(
      { userId, userAgent: req.headers.get("user-agent"), referrer: null },
      sessionId
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[presence] end failed:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
