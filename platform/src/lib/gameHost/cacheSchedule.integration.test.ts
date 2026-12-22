import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const { send } = vi.hoisted(() => ({
  send: vi.fn(async (_schedule: { holds: unknown[]; subscribers: string[] }) => true),
}));
vi.mock("@/lib/db", () => ({ default: async () => mongoose }));
vi.mock("@/lib/gameHost/client", () => ({ updateHostCacheSchedule: send }));

import PlatformEvent from "@/lib/models/PlatformEvent";
import CommunityServer from "@/lib/models/CommunityServer";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import SavedWorld from "@/lib/models/SavedWorld";
import { deleteUnusedSavedWorlds } from "@/lib/savedWorlds";
import { syncHostCacheSchedule } from "./cacheSchedule";

const DAY = 24 * 3600_000;
const now = new Date("2026-12-22T18:00:00Z");
let db: MongoMemoryServer;
beforeAll(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
}, 60_000);
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
beforeEach(async () => {
  await mongoose.connection.db!.dropDatabase();
  send.mockClear();
});

const campaign = (fields: Record<string, unknown> = {}) =>
  PlatformEvent.create({ title: "Winter campaign", eventType: "campaign", gameSlug: "vintage-story", hostType: "playbound",
    additionalGames: [{ gameSlug: "morrowind" }], startsAt: new Date(+now - 40 * DAY), endsAt: new Date(+now + 20 * DAY), status: "live", ...fields });

describe("what the game host is told to keep", () => {
  it("sends running campaigns and paying customers' games, and drops cancelled events", async () => {
    const event = await campaign();
    const [active, ended] = await DedicatedSubscription.create(["active", "canceled"].map((status) =>
      ({ userId: new Types.ObjectId(), regionKey: "us", slotCapacity: 10, status })));
    const server = (slug: string, dedicatedSubscriptionId: unknown, fields = {}) => ({ slug, name: slug, gameSlug: slug, regionKey: "us",
      profileKey: slug + ":base", ownerType: "user", dedicatedSubscriptionId, desiredState: "running", ...fields });
    await CommunityServer.create([
      server("valheim", active._id), server("rust", ended._id),
      server("necesse", active._id, { desiredState: "stopped", lastOccupiedAt: new Date(+now - 5 * DAY) }),
      server("unturned", active._id, { desiredState: "stopped", lastOccupiedAt: new Date(+now - 50 * DAY) }),
    ]);
    await syncHostCacheSchedule(now);
    const until = +now + 20 * DAY;
    expect(send).toHaveBeenLastCalledWith({
      holds: [{ slug: "vintage-story", until }, { slug: "morrowind", until }],
      subscribers: expect.arrayContaining(["valheim", "necesse"]),
    });
    expect(send.mock.lastCall![0].subscribers).toHaveLength(2);
    await PlatformEvent.updateOne({ _id: event._id }, { $set: { status: "cancelled" } });
    await syncHostCacheSchedule(now);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ holds: [] }));
  });
});

describe("campaign worlds", () => {
  it("outlast the unused-world cleanup until the campaign is over", async () => {
    const event = await campaign();
    const world = (name: string, eventId: Types.ObjectId | null = null) => ({ name, eventId, gameSlug: "vintage-story", createdBy: new Types.ObjectId(),
      lastPlayedAt: new Date(+now - 35 * DAY), expiresWhenUnused: true });
    await SavedWorld.create([world("campaign", event._id), world("ordinary")]);
    expect(await deleteUnusedSavedWorlds(30, now, async () => true)).toBe(1);
    expect((await SavedWorld.find().lean()).map((row) => row.name)).toEqual(["campaign"]);
    await PlatformEvent.updateOne({ _id: event._id }, { $set: { endsAt: new Date(+now - 31 * DAY), status: "completed" } });
    expect(await deleteUnusedSavedWorlds(30, now, async () => true)).toBe(1);
  });
});
