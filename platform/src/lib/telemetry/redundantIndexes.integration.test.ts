import { afterAll, beforeAll, expect, it } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoClient } from "mongodb";
import { pruneRedundantTelemetryIndexes } from "./redundantIndexes";

let mongo: MongoMemoryServer;
let client: MongoClient;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  client = await new MongoClient(mongo.getUri()).connect();
}, 120_000);
afterAll(async () => { await client?.close(); await mongo?.stop(); });

it("drops only covered prefixes, preserves raw data and special indexes, and can be repeated", async () => {
  const db = client.db("index-cleanup-isolated");
  const collection = db.collection("telemetryevents");
  await collection.insertOne({ event: "game_installed", userId: "user", isBot: false, sessionId: "session" });
  for (const field of ["event", "userId", "isBot"]) {
    await collection.createIndex({ [field]: 1 });
    await collection.createIndex({ [field]: 1, createdAt: -1 });
  }
  await collection.createIndex({ sessionId: 1 }, { unique: true });
  await collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: 15552000, partialFilterExpression: { event: "page_view" } });
  const before = await collection.find().toArray();
  expect(await pruneRedundantTelemetryIndexes(db, false)).toEqual({ candidates: ["event_1", "userId_1", "isBot_1"], dropped: [] });
  expect(await collection.listIndexes().toArray()).toHaveLength(9);
  expect((await pruneRedundantTelemetryIndexes(db, true)).dropped).toEqual(["event_1", "userId_1", "isBot_1"]);
  expect(await collection.find().toArray()).toEqual(before);
  expect((await collection.listIndexes().toArray()).map(i => i.name)).toContain("sessionId_1");
  expect(await pruneRedundantTelemetryIndexes(db, true)).toEqual({ candidates: [], dropped: [] });
});
