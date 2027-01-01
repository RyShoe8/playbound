import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getConnectSettings } from "@/lib/connect/connectSettings";
import Device from "@/lib/models/Device";
import RemotePlaySession from "@/lib/models/RemotePlaySession";
import { canHost } from "@/lib/devices/streaming";
import type { PatchRemotePlayRequestInput } from "./schema";

export function streamKey(req: Request) {
  const key = req.headers.get("x-playbound-stream-key");
  return key && /^[a-f0-9]{64}$/.test(key) ? createHash("sha256").update(key).digest("hex") : null;
}
export async function boundDevice(req: Request, userId: string, deviceId: string) {
  const key = streamKey(req);
  return key
    ? Device.findOne({ userId, deviceId, streamKeyHash: key })
        .select("capabilities streamingAllowed lastSeenAt")
        .lean()
    : null;
}
export const conflict = (error = "Request is no longer active", status = 409) =>
  NextResponse.json({ error }, { status });
const starts = ["requested", "claimed", "preparing"];
const live = ["ready", "streaming", "interrupted"];
const host = ["claim", "prepare", "ready", "heartbeat", "decline", "finish"];
const rules: Record<string, [string[], string?]> = {
  claim: [["requested"], "claimed"],
  prepare: [["claimed"], "preparing"],
  ready: [["preparing"], "ready"],
  frame: [["ready", "interrupted"], "streaming"],
  heartbeat: [live],
  watch: [live],
  interrupt: [["streaming", "ready"], "interrupted"],
  resume: [["interrupted"], "streaming"],
  leave: [live, "ended"],
  quit: [["streaming"], "ended"],
  cancel: [[...starts, "ready"], "cancelled"],
  decline: [starts, "declined"],
  finish: [[...starts, ...live], "ended"],
};
export function view(row: Record<string, unknown>) {
  return {
    id: String(row._id),
    status: row.status,
    provider: row.provider,
    phase: row.phase,
    protocol: row.protocol,
    generation: row.generation,
    gameSlug: row.gameSlug,
    editionSlug: row.editionSlug,
    terminationReason: row.terminationReason,
    intent: row.intent,
    failureCode: row.failureCode,
    deadline: row.deadline,
    canEnd: row.canEnd === true,
    reconnectable:
      row.phase === "interrupted" &&
      row.reserved === true &&
      !!row.firstFrameAt &&
      Date.now() - Number(row.lastHeartbeat) < 32000 &&
      process.env.PLAYBOUND_NATIVE_STREAMING !== "off",
  };
}
export async function advance(req: Request, userId: string, id: string, body: PatchRemotePlayRequestInput) {
  const row = await RemotePlaySession.findOne({ _id: id, userId }).lean();
  if (!row) return conflict("Request not found", 404);
  const now = Date.now();
  if (+row.expiresAt <= now) return conflict("Request expired", 410);
  const filter = { _id: id, userId, status: row.status, expiresAt: { $gt: new Date(now) } };
  // Allow old clients to release a session during the cutover, never to start one.
  if (row.protocol !== 2 || row.provider !== "nightjar") {
    if (body.status !== "ended" && body.status !== "declined") return conflict("Update PlayBound", 426);
    const updated = await RemotePlaySession.findOneAndUpdate(
      filter,
      {
        $set: {
          status: body.status,
          reserved: false,
          endedAt: new Date(now),
          expiresAt: new Date(now + 30000),
        },
      },
      { returnDocument: "after" },
    ).lean();
    return updated ? NextResponse.json(view(updated)) : conflict();
  }
  const action = body.action;
  if (!action || row.generation !== body.generation || body.status || (body.joinUrl && action !== "ready"))
    return conflict();
  const device = await boundDevice(req, userId, host.includes(action) ? row.hostDeviceId : row.clientDeviceId);
  if (!device) return conflict("Device verification required", 403);
  const [from, to] = rules[action];
  if (starts.includes(row.phase) && +row.deadline <= now) return conflict("Startup expired", 410);
  if (["claim", "prepare", "ready"].includes(action) && !canHost(device)) return conflict("Streaming disabled");
  if (
    body.joinUrl ||
    (["claim", "prepare", "ready"].includes(action) &&
      (process.env.PLAYBOUND_NATIVE_STREAMING === "off" || !device.capabilities?.rubylightHost))
  )
    return conflict("Native streaming disabled");
  if (to === row.phase && (!row.intent || row.intent === action)) return NextResponse.json(view(row));
  if (!from.includes(row.phase)) return conflict();
  const phase = to || row.phase;
  const terminal = ["ended", "cancelled", "declined"].includes(phase);
  const change: Record<string, unknown> = { phase };
  if (action === "claim") Object.assign(change, { claimedAt: new Date(now), deadline: new Date(now + 90000) });
  if (action === "prepare") change.connectedAt = new Date(now);
  if (action === "resume" || (action === "frame" && row.firstFrameAt)) {
    if (!row.firstFrameAt || now - Number(row.lastHeartbeat) > 32000) return conflict("Host session unavailable");
    change.reconnects = (row.reconnects || 0) + 1;
  }
  if (action === "ready")
    Object.assign(change, {
      status: "ready",
      launchedAt: new Date(now),
      canEnd: body.canEnd === true,
      clientSeenAt: new Date(now),
    });
  if (phase === "streaming" && !row.firstFrameAt)
    Object.assign(change, { status: "streaming", firstFrameAt: new Date(now) });
  if (host.includes(action)) {
    change.lastHeartbeat = new Date(now);
    change.expiresAt = new Date(now + 120000);
    if (action === "heartbeat" && now - Number(row.clientSeenAt) > 65000) {
      if (row.phase === "interrupted" && now - Number(row.clientSeenAt) > 110000) {
        Object.assign(change, {
          phase: "ended",
          reserved: false,
          status: "ended",
          endedAt: new Date(now),
          terminationReason: "network_error",
          expiresAt: new Date(now + 30000),
        });
      } else change.phase = "interrupted";
    }
  } else change.clientSeenAt = new Date(now);
  if (action === "decline") change.failureCode = body.failureCode;
  if (terminal)
    Object.assign(change, {
      status: phase === "declined" ? "declined" : "ended",
      reserved: false,
      endedAt: new Date(now),
      intent: action,
      terminationReason: body.terminationReason,
      expiresAt: new Date(now + 30000),
    });
  const metricsEnabled = action === "watch" && (await getConnectSettings()).streamingMetricsEnabled;
  if (action === "watch") change.video = metricsEnabled ? (body.video ?? null) : null;
  const updated = await RemotePlaySession.findOneAndUpdate(
    {
      ...filter,
      phase: row.phase,
      generation: row.generation,
      reserved: true,
      ...(starts.includes(row.phase) ? { deadline: { $gt: new Date() } } : {}),
    },
    { $set: change },
    { returnDocument: "after" },
  ).lean();
  return updated ? NextResponse.json({ ...view(updated), metricsEnabled }) : conflict();
}
