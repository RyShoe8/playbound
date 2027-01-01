import { advance, boundDevice, conflict, view } from "@/lib/remotePlay/lifecycle";
import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import RemotePlaySession from "@/lib/models/RemotePlaySession";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { patchRemotePlayRequestSchema } from "@/lib/remotePlay/schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  await dbConnect();
  const doc = await RemotePlaySession.findOne({ _id: id, userId }).lean();
  if (!doc) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }
  if (
    doc.protocol === 2 &&
    !(await boundDevice(req, userId, doc.clientDeviceId)) &&
    !(await boundDevice(req, userId, doc.hostDeviceId))
  )
    return conflict("Device verification required", 403);
  if (+doc.expiresAt <= Date.now()) return conflict("Request expired", 410);
  return NextResponse.json(view(doc));
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const userId = await getFriendsUserId(req);
    if (!userId) return conflict("Unauthorized", 401);
    const { id } = await context.params;
    const body = patchRemotePlayRequestSchema.parse(await req.json());
    await dbConnect();
    return await advance(req, userId, id, body);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid request" }, { status: 400 });
    }
    console.error("PATCH /api/remote-play/requests/[id] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
