import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { MachineWorldCopy, type WorldCopy } from "@/lib/models/MachineWorldCopy";
import { saveStorageConfigured, saveStore } from "@/lib/saves/storage";
import { list, movableWorld, queueStep, type WorldStep } from "./registry";

/**
 * Copies a stopped world from one of an owner's machines to another.
 *
 * Two home machines can rarely reach each other, so the first uploads the world
 * to private storage and the second downloads it. Each step is an ordinary job,
 * and the machines keep polling, so it finishes with the panel closed. The file
 * is deleted as soon as the copy ends.
 */
const LIFETIME = 3 * 3600_000;
const LINK_SECONDS = 3600;
/** The first machine takes its step within a minute, or it is off. */
const silent = (now: Date) => new Date(+now - 75_000);
type Report = { id: string; state: string; bytes?: number; sha256?: string; error?: string } | undefined;

export const worldCopiesEnabled = () => saveStorageConfigured();
const objectKey = (key: string) => {
  if (!/^[0-9a-f-]{36}$/.test(key)) throw Error("Invalid world copy");
  return "forge-worlds/" + key + ".tar.gz";
};

async function link(copy: Pick<WorldCopy, "key" | "bytes">, upload: boolean) {
  const store = saveStore();
  const target = { Bucket: store.bucket, Key: objectKey(copy.key) };
  try {
    return upload
      ? // Signing the length stops the link from storing anything larger.
        await getSignedUrl(
          store.client,
          new PutObjectCommand({ ...target, ContentType: "application/gzip", ContentLength: copy.bytes!, ACL: "private" }),
          { expiresIn: LINK_SECONDS, signableHeaders: new Set(["content-length", "content-type"]) },
        )
      : await getSignedUrl(store.client, new GetObjectCommand(target), { expiresIn: LINK_SECONDS });
  } finally {
    store.client.destroy();
  }
}
async function clear(key: string) {
  const store = saveStore();
  try {
    await store.client.send(new DeleteObjectCommand({ Bucket: store.bucket, Key: objectKey(key) }));
    await MachineWorldCopy.updateOne({ key }, { $set: { cleared: true } });
  } catch {
    // The daily cleanup tries again.
  } finally {
    store.client.destroy();
  }
}

export async function startCopy(
  owner: string,
  input: { from: string; fromRoom: number; to: string; toRoom: number; game: string },
  now = new Date(),
) {
  if (!worldCopiesEnabled() || input.from === input.to || !movableWorld(input.game)) throw Error("This world can't be copied.");
  const { machines } = await list(owner);
  for (const [id, room] of [[input.from, input.fromRoom], [input.to, input.toRoom]] as const) {
    const machine = machines.find((m) => m.id === id);
    const caps = machine?.capabilities;
    if (!machine?.pairedAt || !caps?.worldsV1 || room > caps.rooms || !caps.games.includes(input.game))
      throw Error("Choose two machines that can run this game.");
  }
  await MachineWorldCopy.updateMany(
    { owner, waiting: { $exists: true }, $or: [{ expires: { $lte: now } }, { started: false, createdAt: { $lte: silent(now) } }] },
    { $set: { state: "failed", error: "late" }, $unset: { waiting: 1 } },
  );
  if (await MachineWorldCopy.exists({ owner, waiting: { $exists: true } })) throw Error("Another world is still being copied.");
  const key = randomUUID();
  const expires = new Date(+now + LIFETIME);
  await MachineWorldCopy.create({ ...input, owner, key, state: "packing", waiting: input.from, checkedAt: now, expires });
  await queueStep(owner, input.from, randomUUID(), stepFor("pack-world", { ...input, key }), new Date(+now + 60_000));
  return latestCopy(owner);
}
const stepFor = (action: WorldStep["action"], copy: Pick<WorldCopy, "game" | "fromRoom" | "toRoom" | "key">) =>
  ({ action, game: copy.game, room: action === "receive-world" ? copy.toRoom : copy.fromRoom, copy: copy.key }) as WorldStep;

export async function latestCopy(owner: string, now = new Date()) {
  const copy = await MachineWorldCopy.findOne({ owner, createdAt: { $gt: new Date(+now - 86_400_000) } })
    .sort({ createdAt: -1 })
    .lean();
  if (!copy) return null;
  const late = copy.waiting && copy.expires <= now;
  const offline = copy.waiting && !copy.started && copy.createdAt <= silent(now);
  const { key: id, game, from, fromRoom, to, toRoom, bytes } = copy;
  return {
    id, game, from, fromRoom, to, toRoom, bytes,
    state: late || offline ? "failed" : copy.state,
    error: late ? "late" : offline ? "offline" : copy.error,
  };
}

/** Between other jobs, ask the machine that a copy waits for how far it is. */
export async function checkCopy(machineId: string, now: Date) {
  const copy = await MachineWorldCopy.findOneAndUpdate(
    { waiting: machineId, expires: { $gt: now }, checkedAt: { $lte: new Date(+now - 4000) } },
    { $set: { checkedAt: now } },
  ).lean();
  if (!copy) return false;
  const room = copy.state === "arriving" ? copy.toRoom : copy.fromRoom;
  await queueStep(copy.owner, machineId, randomUUID(), { ...stepFor("status", copy), room }, new Date(+now + 60_000));
  return true;
}

/** Links are made when the machine takes the step, and are never stored. */
export async function stepDetails(machineId: string, step: WorldStep, now: Date) {
  const copy = await MachineWorldCopy.findOne({ key: step.copy, waiting: machineId, expires: { $gt: now } }).lean();
  if (!copy) return null;
  if (step.action === "status" || step.action === "pack-world") return {};
  if (!copy.bytes || !copy.sha256) return null;
  const upload = step.action === "send-world";
  return { url: await link(copy, upload), ...(upload ? {} : { bytes: copy.bytes, sha256: copy.sha256 }) };
}

export async function settleCopy(machineId: string, step: WorldStep, report: Report, now: Date) {
  const active = { key: step.copy, waiting: machineId };
  const copy = await MachineWorldCopy.findOne(active).lean();
  if (!copy) return;
  const move = async (from: WorldCopy["state"], change: object) =>
    Boolean((await MachineWorldCopy.updateOne({ ...active, state: from }, change)).modifiedCount);
  const told = report?.id === copy.key ? report : undefined;
  // Without a report the machine refused the step or restarted halfway.
  if (!told || told.state === "failed") {
    if (await move(copy.state, { $set: { state: "failed", error: told?.error ?? "stopped" }, $unset: { waiting: 1 } }))
      await clear(copy.key);
    return;
  }
  if (!copy.started) await MachineWorldCopy.updateOne(active, { $set: { started: true } });
  if (told.state === "packed" && told.bytes && told.sha256) {
    if (await move("packing", { $set: { state: "sending", bytes: told.bytes, sha256: told.sha256, checkedAt: now } }))
      await queueStep(copy.owner, copy.from, randomUUID(), stepFor("send-world", copy), copy.expires);
  } else if (told.state === "sent") {
    if (await move("sending", { $set: { state: "arriving", waiting: copy.to, checkedAt: now } }))
      await queueStep(copy.owner, copy.to, randomUUID(), stepFor("receive-world", copy), copy.expires);
  } else if (told.state === "arrived") {
    if (await move("arriving", { $set: { state: "done" }, $unset: { waiting: 1 } })) await clear(copy.key);
  }
}

/** Remove what is left in storage from copies that ended or ran out of time. */
export async function clearOldCopies(now = new Date()) {
  if (!worldCopiesEnabled()) return 0;
  const old = await MachineWorldCopy.find({
    cleared: false,
    // An upload link can outlive the copy by its own hour.
    expires: { $lte: new Date(+now - LINK_SECONDS * 1000) },
  }).limit(100).lean();
  for (const { key } of old) await clear(key);
  return old.length;
}
