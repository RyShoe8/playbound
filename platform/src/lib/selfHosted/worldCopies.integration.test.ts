import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { MachineWorldCopy } from "@/lib/models/MachineWorldCopy";
import { complete, enqueue, enroll, grant, initialize, issue, list, poll } from "./registry";
import { clearOldCopies, latestCopy, startCopy } from "./worldCopies";

const deleted = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/saves/storage", async () => {
  const { S3Client } = await import("@aws-sdk/client-s3");
  return {
    saveStorageConfigured: () => true,
    saveStore: () => {
      const client = new S3Client({
        region: "us-east-1", endpoint: "https://s3.rogly.net", forcePathStyle: true,
        requestChecksumCalculation: "WHEN_REQUIRED", credentials: { accessKeyId: "test", secretAccessKey: "test" },
      });
      client.send = (async (command: { input: { Key: string } }) => void deleted.push(command.input.Key)) as never;
      return { client, bucket: "playbound" };
    },
  };
});
let db: MongoMemoryServer;
beforeAll(async () => {
  db = await MongoMemoryServer.create({ binary: { version: "8.2.11" } });
  await mongoose.connect(db.getUri());
  await initialize();
  await MachineWorldCopy.init();
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
beforeEach(() => void deleted.splice(0));

const info = { system: "ubuntu" as const, games: ["luanti" as const, "satisfactory" as const], rooms: 2, free: 1, settingsV1: true as const, worldsV1: true as const };
async function pair(owner: string) {
  await grant(owner, 3, "admin");
  const machines = [];
  for (const name of ["Attic", "Garage"]) {
    const key = randomBytes(32).toString("hex");
    const id = await enroll(await issue(owner), key, name);
    await poll(id, key, new Date(), info);
    machines.push({ id, key });
  }
  return machines;
}
const base = { online: false, map: null, players: null, bots: null, port: 30000, free: 1 };
const sum = "a".repeat(64);
/** One machine's connector: take the next job and answer it. */
async function turn(machine: { id: string; key: string }, at: number, copy?: object) {
  const now = new Date(at);
  const job = await poll(machine.id, machine.key, now, info);
  if (job) await complete(machine.id, job.key, job.lease!, true, now, { ...base, ...(copy ? { copy } : {}) } as never);
  return job?.payload as Record<string, unknown> | undefined;
}

it("carries a world through both machines with nobody watching, then deletes the file", async () => {
  const owner = "owner-a";
  const [attic, garage] = await pair(owner);
  const start = Date.now();
  const ask = { game: "luanti", from: attic.id, fromRoom: 1, to: garage.id, toRoom: 2 };
  const copy = (await startCopy(owner, ask, new Date(start)))!;
  expect(copy.state).toBe("packing");
  await expect(startCopy(owner, ask)).rejects.toThrow(/still being copied/);
  expect(await latestCopy("someone-else")).toBeNull();

  expect(await turn(attic, start, { id: copy.id, state: "packing" })).toMatchObject({ action: "pack-world", room: 1, copy: copy.id });
  expect(await turn(attic, start + 1000)).toBeUndefined();
  expect(await turn(attic, start + 5000, { id: copy.id, state: "packed", bytes: 77, sha256: sum })).toEqual({ action: "status", game: "luanti", room: 1 });
  const send = (await turn(attic, start + 6000, { id: copy.id, state: "sending", bytes: 77, sha256: sum }))!;
  const upload = new URL(send.url as string);
  expect([send.action, upload.host, upload.pathname]).toEqual(["send-world", "s3.rogly.net", "/playbound/forge-worlds/" + copy.id + ".tar.gz"]);
  expect(upload.searchParams.get("X-Amz-SignedHeaders")).toContain("content-length");
  expect(await turn(garage, start + 6000)).toBeUndefined();
  await turn(attic, start + 11000, { id: copy.id, state: "sent", bytes: 77, sha256: sum });
  expect((await latestCopy(owner))!.state).toBe("arriving");

  const receive = (await turn(garage, start + 12000, { id: copy.id, state: "arriving" }))!;
  expect(receive).toMatchObject({ action: "receive-world", room: 2, bytes: 77, sha256: sum });
  expect(deleted).toEqual([]);
  await turn(garage, start + 17000, { id: copy.id, state: "arrived" });
  expect(await latestCopy(owner)).toMatchObject({ state: "done" });
  expect(deleted).toEqual(["forge-worlds/" + copy.id + ".tar.gz"]);
  expect(await turn(garage, start + 30000)).toBeUndefined();
  // A link is never stored, so it can't leak from the database.
  const stored = JSON.stringify(await mongoose.connection.collection("selfhostedjobs").find().toArray());
  expect(stored).not.toContain("X-Amz");
}, 30000);

it("ends a copy that a machine refuses, forgets or never answers", async () => {
  const owner = "owner-b";
  const [attic, garage] = await pair(owner);
  const ask = { game: "luanti", from: attic.id, fromRoom: 1, to: garage.id, toRoom: 1 };
  const start = Date.now();
  let copy = (await startCopy(owner, ask))!;
  await turn(attic, start + 1000, { id: copy.id, state: "failed", error: "size" });
  expect(await latestCopy(owner)).toMatchObject({ state: "failed", error: "size" });
  copy = (await startCopy(owner, ask))!;
  await turn(attic, start + 1000, { id: copy.id, state: "packing" });
  await turn(attic, start + 9000); // Its service restarted.
  expect(await latestCopy(owner)).toMatchObject({ state: "failed", error: "stopped" });
  await startCopy(owner, ask);
  expect(await latestCopy(owner, new Date(start + 90_000))).toMatchObject({ state: "failed", error: "offline" });
  await startCopy(owner, ask, new Date(start + 90_000));
  deleted.splice(0);
  await clearOldCopies(new Date(start + 5 * 3600_000));
  expect(deleted.length).toBe(2);
}, 30000);

it("only copies movable worlds between the owner's own machines", async () => {
  const [attic, garage] = await pair("owner-c");
  const [other] = await pair("owner-d");
  const ask = { game: "luanti", from: attic.id, fromRoom: 1, to: garage.id, toRoom: 1 };
  for (const change of [{ to: other.id }, { from: other.id }, { to: attic.id }, { game: "satisfactory" }, { game: "openarena" }, { toRoom: 3 }, { game: "constructor" }])
    await expect(startCopy("owner-c", { ...ask, ...change })).rejects.toThrow();
  // A person can't queue the inner steps themselves.
  for (const action of ["pack-world", "send-world", "receive-world"])
    await expect(enqueue("owner-c", attic.id, { action, game: "luanti", room: 1 })).rejects.toThrow();
  expect((await list("owner-c")).machines).toHaveLength(2);
}, 30000);
