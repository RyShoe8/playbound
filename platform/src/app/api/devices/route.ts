import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import Device from "@/lib/models/Device";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { registerDeviceSchema, renameDeviceSchema } from "@/lib/devices/schema";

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
    .select("deviceId name customName platform lastSeenAt capabilities lanAddresses hostPort")
    .lean();
  return NextResponse.json({
    devices: docs.map((d) => ({
      deviceId: d.deviceId,
      name: d.customName || d.name,
      platform: d.platform,
      lastSeenAt: d.lastSeenAt?.toISOString?.() ?? null,
      capabilities: d.capabilities || {},
      lanAddresses: d.lanAddresses || [],
      hostPort: d.hostPort || null,
    })),
  });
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

    // The latest rename wins: a PC reporting a new name was renamed on that PC,
    // so drop the name it was given elsewhere. An unchanged report keeps it.
    await Device.updateOne(
      { userId, deviceId: body.deviceId, name: { $ne: body.name } },
      { $set: { name: body.name }, $unset: { customName: 1 } }
    );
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

    return NextResponse.json({ success: true, deviceId: doc.deviceId, name: doc.customName || doc.name });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid device" }, { status: 400 });
    }
    console.error("Device register error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** PATCH /api/devices — name any computer on this account, online or not. */
export async function PATCH(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = renameDeviceSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid name" }, { status: 400 });
  }
  const { deviceId, name } = parsed.data;
  try {
    await dbConnect();
    const result = await Device.updateOne({ userId, deviceId }, { $set: { customName: name } });
    if (!result.matchedCount) {
      return NextResponse.json({ error: "This computer is no longer linked." }, { status: 404 });
    }
    return NextResponse.json({ success: true, deviceId, name });
  } catch (err) {
    console.error("Device rename error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
