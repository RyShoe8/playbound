import { NextResponse } from "next/server";
import { z } from "zod";
import { getPresenceUserId } from "@/lib/presenceAuth";
import { userFromLauncherBearer } from "@/lib/library";
import { inPreview } from "@/lib/preview";
import { startPresence } from "@/lib/presence/server";
import { CLIENT_REPORTABLE_STATUSES, HEARTBEAT_INTERVAL_MS } from "@/lib/presence/types";

export const presenceBodySchema = z.object({
  status: z.enum(CLIENT_REPORTABLE_STATUSES).optional(),
  page: z.string().max(500).nullish(),
  gameId: z.string().max(120).nullish(),
  editionId: z.string().max(120).nullish(),
  sessionId: z.string().max(100).nullish(),
});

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
    const result = await startPresence(
      {
        userId,
        userAgent: req.headers.get("user-agent"),
        referrer: req.headers.get("referer"),
      },
      { ...body, receiverName }
    );

    return NextResponse.json({
      ok: true,
      sessionId: result.sessionId,
      platform: result.platform,
      device: result.device,
      heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
    }
    console.error("[presence] start failed:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
