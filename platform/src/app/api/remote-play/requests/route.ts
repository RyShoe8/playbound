import { randomUUID } from "node:crypto";
import { boundDevice, conflict, view } from "@/lib/remotePlay/lifecycle";
import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import Device from "@/lib/models/Device";
import RemotePlaySession from "@/lib/models/RemotePlaySession";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { createRemotePlayRequestSchema } from "@/lib/remotePlay/schema";
import { canHost } from "@/lib/devices/streaming";

/**
 * A "requested" row that hasn't been picked up by the host's poll yet must
 * still disappear if the host never comes online — same TTL contract as
 * CouchSession/MultiplayerSession. Once a host acknowledges it (status
 * "ready"/"streaming"), PATCH slides this forward so an active stream never
 * expires mid-session.
 */
const PENDING_TTL_MS = 2 * 60 * 1000;

export async function POST(req: Request) {
  try {
    const userId = await getFriendsUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = createRemotePlayRequestSchema.parse(await req.json());
    await dbConnect();

    const host = await Device.findOne({ userId, deviceId: body.hostDeviceId })
      .select("streamingAllowed capabilities lastSeenAt")
      .lean();
    if (!host) {
      return NextResponse.json({ error: "Host device not registered to this account" }, { status: 404 });
    }

    if (!canHost(host) || !host.lastSeenAt || Date.now() - host.lastSeenAt.getTime() > 150_000) {
      return NextResponse.json(
        { error: "Check streaming permissions in Devices and keep the host launcher open." },
        { status: 409 },
      );
    }
    const v2 = body.protocol === 2 && host.capabilities?.remotePlayV2 === true;
    if (body.hostDeviceId === body.clientDeviceId) return conflict("Choose a different PC");
    const native = body.provider === "nightjar";
    if (!native) return conflict("Update PlayBound and pair Rubylight and Nightjar in Devices.", 426);
    if (!v2 || !host.capabilities?.rubylightHost || process.env.PLAYBOUND_NATIVE_STREAMING === "off")
      return conflict("Open Devices and pair Rubylight on the host first.");
    {
      const client = await boundDevice(req, userId, body.clientDeviceId);
      if (
        !body.targetProof ||
        !body.requestKey ||
        !client?.capabilities?.remotePlayClient ||
        !client.lastSeenAt ||
        Date.now() - Number(client.lastSeenAt) > 150000
      )
        return conflict("Register this PC again", 403);
      if (!client.capabilities?.nightjarClient) return conflict("Enable native streaming on both PCs");
      const existing = await RemotePlaySession.findOne({
        userId,
        clientDeviceId: body.clientDeviceId,
        requestKey: body.requestKey,
      }).lean();
      if (existing) {
        if (
          existing.provider !== "nightjar" ||
          existing.targetProof !== body.targetProof ||
          existing.hostDeviceId !== body.hostDeviceId ||
          existing.gameSlug !== body.gameSlug ||
          existing.editionSlug !== (body.editionSlug ?? null)
        )
          return conflict("Request already used");
        return NextResponse.json(view(existing));
      }
      const now = new Date();
      await RemotePlaySession.updateMany(
        {
          userId,
          hostDeviceId: body.hostDeviceId,
          reserved: true,
          $or: [{ expiresAt: { $lte: now } }, { status: "requested", deadline: { $lte: now } }],
        },
        { $set: { reserved: false, status: "ended", phase: "expired", endedAt: now } },
      );
    }
    const doc = await RemotePlaySession.create({
      provider: "nightjar",
      targetProof: body.targetProof,
      protocol: 2,
      requestKey: body.requestKey,
      reserved: true,
      phase: "requested",
      generation: randomUUID(),
      deadline: new Date(Date.now() + 45000),
      userId,
      hostDeviceId: body.hostDeviceId,
      clientDeviceId: body.clientDeviceId,
      gameSlug: body.gameSlug,
      editionSlug: body.editionSlug ?? null,
      status: "requested",
      expiresAt: new Date(Date.now() + PENDING_TTL_MS),
    });

    return NextResponse.json(view(doc), { status: 201 });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return conflict("That PC is already starting a stream");
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid request" }, { status: 400 });
    }
    console.error("POST /api/remote-play/requests failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const forDevice = new URL(req.url).searchParams.get("forDevice")?.trim();
  if (!forDevice) {
    return NextResponse.json({ error: "forDevice required" }, { status: 400 });
  }
  await dbConnect();
  const docs = await RemotePlaySession.find({
    protocol: 2,
    provider: "nightjar",
    phase: "requested",
    deadline: { $gt: new Date() },
    userId,
    hostDeviceId: forDevice,
    status: "requested",
    expiresAt: { $gt: new Date() },
  })
    .select(
      "_id clientDeviceId gameSlug editionSlug startedAt protocol generation deadline provider requestKey targetProof",
    )
    .sort({ startedAt: 1 })
    .lean();
  // A request may have raced a permission change. Avoid a device lookup on idle polls.
  const device = docs.length ? await boundDevice(req, userId, forDevice) : null;
  const verified = device && canHost(device) && device.capabilities?.rubylightHost;
  return NextResponse.json({
    requests: (verified ? docs : []).map((d) => ({
      id: d._id.toString(),
      provider: d.provider,
      requestKey: d.requestKey,
      targetProof: d.targetProof,
      protocol: d.protocol,
      generation: d.generation,
      deadline: d.deadline,
      clientDeviceId: d.clientDeviceId,
      gameSlug: d.gameSlug,
      editionSlug: d.editionSlug,
      startedAt: d.startedAt?.toISOString?.() ?? null,
    })),
  });
}
