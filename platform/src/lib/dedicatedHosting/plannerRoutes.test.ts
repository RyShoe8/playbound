import { it, expect, vi, beforeAll, afterAll } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Profile from "@/lib/models/CommunityServerProfile";
import { GET, POST } from "@/app/api/hosting/plan/route";
import {
  GET as getReview,
  POST as review,
} from "@/app/api/admin/hosting/sizing/route";
const actor = vi.hoisted(() => ({ owner: "first", write: false }));
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: () => actor.owner }));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminViewSession: () => ({
    session: { user: { role: "admin_viewer" } },
  }),
  requireAdminSession: () =>
    actor.write
      ? { session: { user: { id: "operator" } } }
      : { error: new Response(null, { status: 403 }) },
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("./plannerData", () => ({
  plannerData: async () => ({
    online: true,
    games: [{ key: "a" }],
    plans: [{ region: "east" }],
  }),
}));
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: "8.2.11" } });
  await mongoose.connect(mongo.getUri());
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
const request = (data?: unknown) =>
  new Request(
    "https://example.test/?key=a&os=ubuntu",
    data
      ? {
          method: "POST",
          body: JSON.stringify(data),
          headers: { "content-type": "application/json" },
        }
      : {},
  );
it("keeps drafts scoped, time-limited and free of hardware or injected price data", async () => {
  const choice = { selected: [["a", 4, 1]], region: "east", timing: "switch" };
  expect((await POST(request({ ...choice, price: 1 }))).status).toBe(400);
  expect((await POST(request(choice))).status).toBe(200);
  actor.owner = "second";
  expect((await (await GET(request())).json()).choice).toBeNull();
  actor.owner = "first";
  expect((await (await GET(request())).json()).choice).toEqual(choice);
  await mongoose.models.HostingDraft.updateOne(
    { _id: actor.owner },
    { $set: { expires: new Date(0) } },
  );
  expect((await (await GET(request())).json()).choice).toBeNull();
});
it("allows only full admins to update sizing and protects concurrent edits and measurements", async () => {
  await Profile.create({
    key: "a",
    gameSlug: "a",
    recipeSlug: "a",
    sampleCount: 17,
  });
  const data = {
    key: "a",
    os: "ubuntu",
    revision: null,
    version: null,
    baseline: 1,
    metrics: { cores: 1, ram: 2, disk: 3, ports: 1, players: 3, upload: 4 },
    reason: "Fixture test",
  };
  expect((await review(request(data))).status).toBe(403);
  actor.write = true;
  expect((await review(request(data))).status).toBe(200);
  expect((await review(request(data))).status).toBe(409);
  const saved = await (await getReview(request())).json();
  expect(saved).toMatchObject({ current: true, count: 17, canEdit: false });
  expect(
    (
      await review(
        request({ ...data, revision: saved.latest.revision, metrics: null }),
      )
    ).status,
  ).toBe(200);
  expect((await (await getReview(request())).json()).current).toBe(false);
});
