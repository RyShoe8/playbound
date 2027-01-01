import { streamKey } from "@/lib/remotePlay/lifecycle";
import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import Device from "@/lib/models/Device";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { registerDeviceSchema, renameDeviceSchema, streamingPermissionSchema } from "@/lib/devices/schema";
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
    .select("deviceId name customName platform lastSeenAt streamingAllowed capabilities lanAddresses hostPort")
    .lean();
  return NextResponse.json({
    nativeStreamingAvailable:process.env.PLAYBOUND_NATIVE_STREAMING!=="off",
    devices: docs.map((d) => ({
      deviceId: d.deviceId,
      name: d.customName || d.name,
      platform: d.platform,
      lastSeenAt: d.lastSeenAt?.toISOString?.() ?? null,
      ...streamingState(d),
      lanAddresses: d.lanAddresses || [],
      hostPort: d.hostPort || null,
    })),
  });
}

/** Name any computer on this account, online or not. */
async function renameDevice(userId: string, body: unknown) {
  const parsed = renameDeviceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid name" }, { status: 400 });
  }
  const { deviceId, name } = parsed.data;
  await dbConnect();
  const result = await Device.updateOne({ userId, deviceId }, { $set: { customName: name } });
  if (!result.matchedCount) return NextResponse.json({ error: "Computer not found" }, { status: 404 });
  return NextResponse.json({ deviceId, name });
}

/**
 * PATCH /api/devices — `{deviceId, name}` renames a PC, `{deviceId, streamingAllowed}`
 * changes its account permission. Neither may register a PC or refresh its heartbeat.
 */
export async function PATCH(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (body && typeof body === "object" && "name" in body) return renameDevice(userId, body);
  const parsed = streamingPermissionSchema.safeParse(body);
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
      { $set: { status: "declined", phase:"declined", reserved:false, endedAt: new Date() } }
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
 *
 * The reply carries the name the account shows for this PC, so a launcher
 * renamed from elsewhere can adopt it.
 */
export async function POST(req: Request) {
  try {
    const userId = await getFriendsUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = registerDeviceSchema.parse(await req.json());
    await dbConnect();

    const key = streamKey(req);
    if (body.capabilities?.remotePlayV2 && !key) {
      return NextResponse.json({error:"Device verification required"},{status:400});
    }
    if((body.capabilities?.rubylightHost||body.capabilities?.nightjarClient) && (!body.capabilities.remotePlayV2 || !key)) {
      return NextResponse.json({error:"Device verification required"},{status:403});
    }
    const bind=key && body.capabilities?.remotePlayV2;
    const identity={userId,deviceId:body.deviceId,
      ...(key ? {$or:[{streamKeyHash:null},{streamKeyHash:key}]} : {streamKeyHash:null})};
    // The latest rename wins: a PC reporting a new name was renamed on that PC,
    // so drop the name it was given elsewhere. An unchanged report keeps it.
    await Device.updateOne(
      { ...identity, name: { $ne: body.name } },
      { $set: { name: body.name }, $unset: { customName: 1 } }
    );
    const doc = await Device.findOneAndUpdate(
      identity,
      {
        $set: {
          name: body.name,
          ...(bind ? {streamKeyHash:key} : {}),
          ...(body.platform ? { platform: body.platform } : {}),
          lastSeenAt: new Date(),
          ...(body.capabilities ? { capabilities: body.capabilities } : {}),
          ...(body.lanAddresses ? { lanAddresses: body.lanAddresses } : {}),
          ...(body.hostPort !== undefined ? { hostPort: body.hostPort } : {}),
        },
      },
      { upsert: true, returnDocument: "after" }
    );

    return NextResponse.json({ success: true, deviceId: doc.deviceId, name: doc.customName || doc.name });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid device" }, { status: 400 });
    }
    if ((err as {code?:number}).code===11000) return NextResponse.json({error:"Device key changed"},{status:409});
    console.error("Device register error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
