/**
 * Private developer gateway. Uses IPC only, a throwaway loopback database
 * and synthetic users. No credentials, catalog reads, OAuth or Stripe.
 */
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import {
  initialize,
  grant,
  issue,
  enroll,
  enqueue,
  poll,
  complete,
  disconnect,
  list,
  authorize,
} from "../src/lib/selfHosted/registry";
import Party from "../src/lib/models/Party";
import { isIP } from "node:net";
import { z } from "zod";
if (
  !process.send ||
  process.env.PB_ISOLATED_HOST !== "1" ||
  process.env.MONGODB_URI
)
  throw Error("Only runs in isolated pilot mode");
const native = process.env.PB_NATIVE_PILOT === "1";
const owner = new mongoose.Types.ObjectId().toString();
let db: MongoMemoryServer;
let machineId = "";
let lastEndpoint: { host: string; port: number } | undefined;
const identity = z.string().regex(/^[0-9a-f]{64}$/);
const event = z.discriminatedUnion("op", [
  z.object({ op: z.literal("pair"), identity }),
  z.object({ op: z.literal("request"), identity, action: z.unknown() }),
  z.object({
    op: z.literal("ack"),
    key: z.string(),
    lease: z.string(),
    ok: z.boolean(),
    host: z.string().optional(),
  }),
  z.object({ op: z.enum(["disconnect", "party", "endParty", "info"]) }),
]);
async function main() {
  db = await MongoMemoryServer.create({
    binary: { version: "8.2.11" },
    instance: { ip: "127.0.0.1", dbName: "self_hosted_pilot" },
    auth: {
      enable: true,
      customRootName: "pilot",
      customRootPwd: randomUUID(),
    },
  });
  await mongoose.connect(db.getUri(), {
    authSource: "admin",
    user: "pilot",
    pass: db.auth?.customRootPwd,
  });
  await Promise.all([initialize(), Party.init()]);
  await grant(owner, 1, "local-test-admin");
}
const ready = main();
async function handle(input: unknown) {
  await ready;
  const message = event.parse(input);
  if (message.op === "pair") {
    if (!machineId)
      machineId = await enroll(
        await issue(owner),
        message.identity,
        native ? "Windows on this PC" : "Ubuntu on this PC",
      );
    return { id: machineId };
  }
  await authorize(owner, machineId);
  if (message.op === "info") return list(owner);
  if (message.op === "request") {
    const job = await enqueue(owner, machineId, message.action);
    const delivery = await poll(machineId, message.identity);
    if (!delivery || delivery.key !== job.key)
      throw Error("Previous operation pending. Refresh to reconcile.");
    return delivery;
  }
  if (message.op === "ack") {
    await complete(machineId, message.key, message.lease, message.ok);
    lastEndpoint =
      message.ok && message.host && isIP(message.host) === 4
        ? { host: native ? "127.0.0.1" : message.host, port: native ? 27969 : 27960 }
        : undefined;
    return {};
  }
  const filter = {
    leaderId: owner,
    status: { $ne: "ended" },
    "publicServer.id": machineId,
  };
  if (message.op === "party") {
    if (!lastEndpoint)
      throw Error("Start the server before starting a test party.");
    // Use the real party model in the disposable database. The address stays private to this PC.
    const party = await Party.findOneAndUpdate(
      filter,
      {
        $set: {
          lastActivity: new Date(),
          "publicServer.host": lastEndpoint.host,
        },
        $setOnInsert: {
          name: "OpenArena local test",
          gameSlug: "openarena",
          members: [{ userId: owner, role: "leader", ready: true }],
          status: "forming",
          visibility: "friends",
          voiceEnabled: false,
          hostMode: "public",
          "publicServer.port": lastEndpoint.port,
          "publicServer.name": "OpenArena on this PC",
          maxSize: 8,
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true },
    );
    return { partyId: String(party._id), endpoint: party.publicServer };
  }
  await Party.updateOne(filter, { $set: { status: "ended" } });
  if (message.op === "disconnect") {
    await disconnect(owner, machineId);
    machineId = "";
    lastEndpoint = undefined;
  }
  return {};
}
process.on("message", async ({ seq, input }) => {
  try {
    const data = await handle(input);
    if (process.connected) process.send?.({ seq, data });
  } catch (error) {
    if (process.connected)
      process.send?.({
        seq,
        error:
          error instanceof Error ? error.message : "Pilot gateway unavailable",
      });
  }
});
process.on("disconnect", async () => {
  await ready.catch(() => {});
  await mongoose.disconnect();
  await db?.stop();
  process.exit(0);
});
