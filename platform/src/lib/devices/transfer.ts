import { supportsReceiver } from "./receiverOS";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import PlatformSession from "@/lib/models/PlatformSession";
import Party from "@/lib/models/Party";
import { launchSelection } from "@/lib/playTogether/party/launchSelection";
import { STALE_AFTER_MS } from "@/lib/presence/types";

// This is a bookmark for one live launcher session. Never store a protocol URL,
// server address, executable, credential or arbitrary command here.
const id = z.string().regex(/^[a-f0-9]{24}$/);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/);
const key = z.string().uuid();
export const destination = z.union([
  z.object({ gameSlug: slug, editionSlug: slug.optional(), intent: z.literal("install").optional() }).strict(),
  z.object({ gameSlug:slug, editionSlug:slug.optional(), eventId:id, eventStartsAt:z.string().datetime() }).strict(),
  z.object({ partyId: id, selection: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
]);
export const browserRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("devices") }).strict(),
  z.object({ action: z.literal("send"), device: id, target: destination }).strict(),
  z.object({ action: z.literal("status"), device: id, id: key }).strict(),
  z.object({ action: z.literal("cancel"), device: id, id: key }).strict(),
]);
export const deviceRequest = z.object({
  action: z.enum(["receive", "accept", "opened", "dismiss", "fail"]),
  sessionId: key, id: key,
}).strict();

type Target = z.infer<typeof destination>;
type DeviceRequest = z.infer<typeof deviceRequest>;
const pending = ["waiting","received","opening"];
const lifetime = 120_000;
function live(userId: string, now: Date) {
  return { userId, platform: "launcher", status: "active", receiverName: { $exists: true },
    lastHeartbeat: { $gte: new Date(+now - STALE_AFTER_MS) } };
}

export async function receivers(userId: string, now = new Date(), exceptSession?: string) {
  const rows = await PlatformSession.find({...live(userId, now), ...(exceptSession && {sessionId:{$ne:exceptSession}})})
    .sort({ lastHeartbeat: -1 }).select("_id receiverName os").limit(20).lean();
  return rows.map(r => ({ device: String(r._id), name: r.receiverName, os: r.os }));
}

export async function partyTarget(userId: string, target: Extract<Target,{partyId:string}>) {
  const room = await Party.findOne({ _id: target.partyId, "members.userId": userId, status: { $ne: "ended" } }).lean();
  if (!room || launchSelection(room) !== target.selection) return null;
  return String(room.name || "Your party").slice(0,120);
}

export async function queueTransfer(userId: string, device: string, target: Target, title: string, now = new Date()) {
  const transfer = { id: randomUUID(), phase: "waiting", title: title.slice(0,160),
    expiresAt: new Date(+now + lifetime), ...target };
  let os: string | undefined;
  if ("eventId" in target) {
    const {confirmPreparation} = await import("@/lib/events/partyPreparation");
    const [plan, receiver] = await Promise.all([confirmPreparation(userId,target,now),
      PlatformSession.findOne({ ...live(userId,now), _id:device }).select("os").lean()]);
    if (!plan || !receiver?.os || !supportsReceiver(plan.platforms,receiver.os)) return null;
    os = receiver.os;
    transfer.title = plan.title.slice(0,160);
  }
  const result = await PlatformSession.updateOne({
    ...live(userId, now), _id: device, ...(os && {os}),
    $or: [{ "transfer.phase": { $nin: pending } }, { "transfer.expiresAt": { $lte: now } }],
  }, { $set: { transfer } });
  if (!result.matchedCount) return null;
  return { id: transfer.id, phase: transfer.phase, expiresAt: transfer.expiresAt };
}

export async function transferStatus(userId: string, device: string, requestId: string, cancel: boolean, now = new Date()) {
  const filter = { _id: device, ...live(userId, now), "transfer.id": requestId, "transfer.expiresAt": { $gt: now } };
  if (cancel) {
    await PlatformSession.updateOne({ ...filter, "transfer.phase": { $in: ["waiting","received"] } },
      { $set: { "transfer.phase": "cancelled" } });
  }
  const session = await PlatformSession.findOne(filter).select("transfer.phase").lean();
  return { phase: session?.transfer?.phase ?? "expired" };
}

export async function advanceTransfer(userId: string, req: DeviceRequest, now = new Date()) {
  const from = { receive:["waiting","received"], accept:["received"], opened:["opening","opened"],
    dismiss:["waiting","received"], fail:["opening"] };
  const to = { receive:"received", accept:"opening", opened:"opened", dismiss:"dismissed", fail:"failed" };
  const filter = { ...live(userId, now), sessionId: req.sessionId, "transfer.id": req.id,
    "transfer.phase": { $in: from[req.action] }, "transfer.expiresAt": { $gt: now } };
  const session = await PlatformSession.findOne(filter).select("transfer os").lean();
  const target = session?.transfer;
  if (!target) return null;
  if (target.eventId && ["receive","accept","opened"].includes(req.action)) {
    const {confirmPreparation} = await import("@/lib/events/partyPreparation");
    const plan = await confirmPreparation(userId,{...target,eventId:target.eventId},now);
    if (!plan || !supportsReceiver(plan.platforms,session?.os)) {
      await PlatformSession.updateOne(filter, { $set: { "transfer.phase": "changed" } });
      return null;
    }
  }
  if (target.partyId && ["receive","accept","opened"].includes(req.action) &&
      !await partyTarget(userId, {partyId: target.partyId, selection: target.selection})) {
    await PlatformSession.updateOne(filter, { $set: { "transfer.phase": "changed" } });
    return null;
  }
  // Only one of Cancel and Accept can win. Repeat deliveries never reopen a view.
  const phase = to[req.action];
  const updated = await PlatformSession.updateOne({ ...filter, "transfer.expiresAt": { $gt: new Date(Math.max(+now, Date.now())) } },
    { $set: { "transfer.phase": phase } });
  if (!updated.matchedCount) return null;
  if (req.action !== "receive" && req.action !== "accept") return { phase };
  return { phase, id: req.id, title: target.title, expiresAt: target.expiresAt,
    ...(target.partyId ? {partyId: target.partyId, selection: target.selection} :
      {gameSlug: target.gameSlug, editionSlug: target.editionSlug, ...(target.intent === 'install' && {intent:'install'})}) };
}
