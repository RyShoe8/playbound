import { NextResponse } from "next/server";
import { z } from "zod";
import { getPresenceUserId } from "@/lib/presenceAuth";
import { userFromLauncherBearer } from "@/lib/library";
import { inPreview } from "@/lib/preview";
import { heartbeat } from "@/lib/presence/server";
import { presenceBodySchema } from "@/app/api/presence/start/route";

export async function POST(req: Request) {
  const receiver = inPreview("navigation") && req.headers.get("x-playbound-receiver") === "1";
  const userId = receiver ? (await userFromLauncherBearer(req))?._id?.toString() : await getPresenceUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  try {
    const raw = await req.json().catch(() => ({}));
    const body = presenceBodySchema.parse(raw);
    const receiverName = receiver ? z.string().trim().min(1).max(64).parse(raw.receiverName) : undefined;
    const delivery = await heartbeat(
      {
        userId,
        userAgent: req.headers.get("user-agent"),
        referrer: null,
      },
      { ...body, receiverName }
    );
    return NextResponse.json({ ok: true, ...delivery });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
    }
    console.error("[presence] heartbeat failed:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
