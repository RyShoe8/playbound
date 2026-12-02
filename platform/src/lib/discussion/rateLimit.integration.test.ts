import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import RateLimitBucket from "@/lib/models/RateLimitBucket";
import { checkRateLimit } from "./rateLimit";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "rate-limit-isolated", monitorCommands: true });
  await RateLimitBucket.init();
}, 120_000);
beforeEach(async () => { await RateLimitBucket.deleteMany({}); });
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

it("admits exactly the limit under concurrent first requests", async () => {
  const responses = await Promise.all(Array.from({ length: 40 }, () => checkRateLimit("burst", { max: 7, windowMs: 60_000 })));
  expect(responses.filter(r => r.ok)).toHaveLength(7);
  expect(await RateLimitBucket.countDocuments({ key: "burst" })).toBe(1);
  expect((await RateLimitBucket.findOne({ key: "burst" }))?.count).toBe(7);
});

it("resets an expired bucket atomically without extending denied requests", async () => {
  await RateLimitBucket.create({ key: "expired", count: 90, windowStart: new Date(0), expiresAt: new Date(1) });
  const responses = await Promise.all(Array.from({ length: 15 }, () => checkRateLimit("expired", { max: 3, windowMs: 60_000 })));
  expect(responses.filter(r => r.ok)).toHaveLength(3);
  const before = await RateLimitBucket.findOne({ key: "expired" }).lean();
  expect(await checkRateLimit("expired", { max: 3, windowMs: 60_000 })).toMatchObject({ ok: false });
  const after = await RateLimitBucket.findOne({ key: "expired" }).lean();
  expect(after?.expiresAt).toEqual(before?.expiresAt);
  expect(after?.count).toBe(3);
});

it("uses one database command per ordinary request and treats dollar keys literally", async () => {
  const commands: string[] = [];
  const listener = (e: { commandName: string }) => { commands.push(e.commandName); };
  mongoose.connection.getClient().on("commandStarted", listener);
  try {
    expect(await checkRateLimit("$literal-key", { max: 2, windowMs: 60_000 })).toEqual({ ok: true });
    expect(await checkRateLimit("$literal-key", { max: 2, windowMs: 60_000 })).toEqual({ ok: true });
    expect(await checkRateLimit("$literal-key", { max: 2, windowMs: 60_000 })).toMatchObject({ ok: false });
    expect(commands).toEqual(["findAndModify", "findAndModify", "findAndModify"]);
  } finally { mongoose.connection.getClient().off("commandStarted", listener); }
});
