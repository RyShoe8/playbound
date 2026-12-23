import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import Device from "@/lib/models/Device";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { registerDeviceSchema, streamingPermissionSchema } from "@/lib/devices/schema";
import { streamingState } from "@/lib/devices/streaming";
import RemotePlaySession from "@/lib/models/RemotePlaySession";

/**
 * GET /api/devices — every PC registered to this account, for PlayBound
 * Remote's device picker and the "Ryan's Gaming PC is available" checks a
 * client makes before offering "Play Remotely".
 */
export async function GET(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await dbConnect();
  const docs = await Device.find({ userId })
    .select("deviceId name platform lastSeenAt streamingAllowed capabilities lanAddresses hostPort")
    .lean();
  return NextResponse.json({
    devices: docs.map((d) => ({
      deviceId: d.deviceId,
      name: d.name,
      platform: d.platform,
      lastSeenAt: d.lastSeenAt?.toISOString?.() ?? null,
      ...streamingState(d),
      lanAddresses: d.lanAddresses || [],
      hostPort: d.hostPort || null,
    })),
  });
}

/** Changing account permission must never register a PC or refresh its heartbeat. */
export async function PATCH(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = streamingPermissionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid streaming setting" }, { status: 400 });

  const { deviceId, streamingAllowed } = parsed.data;
  await dbConnect();
  const device = await Device.findOneAndUpdate(
    { userId, deviceId },
    { $set: { streamingAllowed } },
    { returnDocument: "after" }
  ).select("streamingAllowed capabilities").lean();
  if (!device) return NextResponse.json({ error: "Computer not found" }, { status: 404 });

  if (!streamingAllowed) {
    await RemotePlaySession.updateMany(
      { userId, hostDeviceId: deviceId, status: "requested" },
      { $set: { status: "declined", endedAt: new Date() } }
    );
  }
  return NextResponse.json(streamingState(device));
}

/**
 * POST /api/devices — a PlayBound launcher registers/updates itself as a
 * known device on this account. Called on startup and whenever Remote Play
 * is enabled/disabled or a capability changes (e.g. hardware-encoder probe
 * result). Upsert, keyed `{userId, deviceId}` — never creates a second row
 * for the same physical PC.
 */
export async function POST(req: Request) {
  try {
    const userId = await getFriendsUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = registerDeviceSchema.parse(await req.json());
    await dbConnect();

    const doc = await Device.findOneAndUpdate(
      { userId, deviceId: body.deviceId },
      {
        $set: {
          name: body.name,
          ...(body.platform ? { platform: body.platform } : {}),
          lastSeenAt: new Date(),
          ...(body.capabilities ? { capabilities: body.capabilities } : {}),
          ...(body.lanAddresses ? { lanAddresses: body.lanAddresses } : {}),
          ...(body.hostPort !== undefined ? { hostPort: body.hostPort } : {}),
        },
      },
      { upsert: true, returnDocument: "after" }
    );

    return NextResponse.json({ success: true, deviceId: doc.deviceId });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid device" }, { status: 400 });
    }
    console.error("Device register error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
