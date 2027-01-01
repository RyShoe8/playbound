import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { POST as register, PATCH as permission } from "@/app/api/devices/route";
import { GET as poll, POST } from "@/app/api/remote-play/requests/route";
import { GET, PATCH } from "@/app/api/remote-play/requests/[id]/route";
import RemotePlaySession from "@/lib/models/RemotePlaySession";
import { setStreamingMetricsEnabled } from "@/lib/connect/connectSettings";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const userId = new Types.ObjectId().toString();
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => userId }));
let db: MongoMemoryServer;
const host = "host-computer",
  client = "client-computer";
const req = (key: string, body?: object, method = "POST") =>
  new Request("http://localhost/?forDevice=" + host, {
    method: body ? method : "GET",
    headers: { "x-playbound-stream-key": key.repeat(64) },
    body: body ? JSON.stringify(body) : undefined,
  });
const create = (requestKey = randomUUID()) =>
  POST(
    req("b", {
      provider: "nightjar",
      targetProof: "a".repeat(64),
      protocol: 2,
      requestKey,
      hostDeviceId: host,
      clientDeviceId: client,
      gameSlug: "sample",
      editionSlug: "gold",
    }),
  );
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const act = (row: { id: string; generation: string }, action: string, key = "a") =>
  PATCH(req(key, { action, generation: row.generation }, "PATCH"), context(row.id));
beforeAll(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  await RemotePlaySession.init();
  for (const [deviceId, key] of [
    [host, "a"],
    [client, "b"],
  ])
    expect(
      (
        await register(
          req(key, {
            deviceId,
            name: deviceId,
            capabilities: {
              remotePlayV2: true,
              rubylightHost: true,
              nightjarClient: true,
              remotePlayHost: true,
              remotePlayClient: true,
            },
          }),
        )
      ).ok,
    ).toBe(true);
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
it("coordinates both launcher roles with the real routes through reconnect and graceful leave", async () => {
  // Use the shipping CommonJS coordinator. Only the installed native pair and game
  // process are simulated. Both roles still authenticate through the real API.
  const { createClient, createCoordinator } = createRequire(import.meta.url)(
    "../../../../launcher/services/main/remotePlayCoordinator.js",
  );
  const calls: string[] = [];
  let attach!: () => void;
  const bridge = new Promise<void>((resolve) => {
    attach = resolve;
  });
  let hostStart: Promise<unknown> | undefined;
  const api = (key: string) => async (row: { id: string }, body?: object) => {
    const response = await (body
      ? PATCH(req(key, body, "PATCH"), context(row.id))
      : GET(req(key), context(row.id)));
    if (!response.ok) throw Object.assign(Error("handoff failed"), { status: response.status });
    return response.json();
  };
  const owner = createCoordinator({
    api: api("a"),
    busy: () => false,
    allowed: () => true,
    openSession: async () => bridge,
    launch: async (t: { request: { editionSlug: string } }) => calls.push(t.request.editionSlug),
    stopSession: async (t: { quit: boolean }) => calls.push(t.quit ? "quit" : "release"),
    onError: () => calls.push("error"),
  });
  let now = 0;
  const player = createClient({
    api: api("b"),
    progress: () => {},
    now: () => now,
    create: async () => {
      const response = await create();
      const pending = await (await poll(req("a"))).json();
      hostStart = owner.accept(pending.requests[0]);
      return response.json();
    },
    wait: async (ms: number) => {
      now += ms;
      if (player.current()?.opened) await player.frame();
      else await new Promise((resolve) => setTimeout(resolve, 10));
    },
    open: async () => {
      calls.push("viewer");
      attach();
      await hostStart;
    },
    recover: async () => true,
  });
  expect(await player.run({})).toEqual({ ok: true });
  await player.lost(player.current(), "disconnected");
  await player.frame();
  expect(player.current().playing).toBe(true);
  await player.stop();
  await owner.tick();
  expect(owner.active()).toBeNull();
  expect(calls).toEqual(["viewer", "gold", "viewer", "release"]);
});
it("a stale installation cannot overwrite a paired device", async () => {
  for (const key of ["b", ""]) {
    expect((await register(req(key, { deviceId: host, name: "other" }))).status).toBe(409);
  }
});
it("one winner, device bound roles, real first frame, sliding expiry, terminal state", async () => {
  const starts = await Promise.all([create(), create()]);
  expect(starts.map((r) => r.status).sort()).toEqual([201, 409]);
  const row = await starts.find((r) => r.ok)!.json();
  expect((await (await poll(req("b"))).json()).requests).toHaveLength(0);
  expect((await (await poll(req("a"))).json()).requests).toHaveLength(1);
  expect((await act(row, "claim", "b")).status).toBe(403);
  expect((await act(row, "ready")).status).toBe(409);
  for (const action of ["claim", "claim", "prepare", "ready"]) expect((await act(row, action)).ok).toBe(true);
  expect((await (await act(row, "frame", "b")).json()).status).toBe("streaming");
  await RemotePlaySession.updateOne({ _id: row.id }, { $set: { expiresAt: new Date(Date.now() + 5000) } });
  expect((await act(row, "heartbeat")).ok).toBe(true);
  expect(Number((await RemotePlaySession.findById(row.id))!.expiresAt)).toBeGreaterThan(Date.now() + 110000);
  const before = await RemotePlaySession.findById(row.id);
  expect(+before.connectedAt).toBeGreaterThanOrEqual(+before.claimedAt);
  expect(+before.launchedAt).toBeGreaterThanOrEqual(+before.connectedAt);
  expect((await (await act(row, "interrupt", "b")).json()).reconnectable).toBe(true);
  expect((await act(row, "resume", "a")).status).toBe(403);
  expect((await act(row, "resume", "b")).ok).toBe(true);
  expect((await act(row, "resume", "b")).ok).toBe(true);
  const resumed = await RemotePlaySession.findById(row.id);
  expect(resumed.reconnects).toEqual(1);
  expect(resumed.firstFrameAt).toEqual(before.firstFrameAt);
  const video = {
    codec: "AV1",
    width: 1920,
    height: 1080,
    targetFps: 120,
    shownFps: 110,
    receivedFps: 111,
    mbps: 36,
    hostMs: null,
    decodeMs: 3,
    rttMs: 10,
    lossPct: 0,
  };
  const watch = () =>
    PATCH(req("b", { action: "watch", generation: row.generation, video }, "PATCH"), context(row.id));
  for (const enabled of [true, false]) {
    await setStreamingMetricsEnabled(enabled);
    expect((await (await watch()).json()).metricsEnabled).toBe(enabled);
    expect((await RemotePlaySession.findById(row.id))?.video).toEqual(enabled ? video : null);
  }
  expect((await act(row, "quit", "a")).status).toBe(403);
  expect((await (await act(row, "leave", "b")).json()).intent).toBe("leave");
  expect((await act(row, "ready")).status).toBe(409);
  expect((await GET(req("c"), context(row.id))).status).toBe(403);
});
it("duplicates reuse the same request, cancellation or revocation prevents launch", async () => {
  vi.stubEnv("PLAYBOUND_NATIVE_STREAMING", "off");
  try {
    expect((await create()).status).toBe(409);
  } finally {
    vi.unstubAllEnvs();
  }
  const key = randomUUID();
  const row = await (await create(key)).json();
  expect((await (await create(key)).json()).id).toBe(row.id);
  expect((await act(row, "claim")).ok).toBe(true);
  expect((await act(row, "cancel", "b")).ok).toBe(true);
  expect((await act(row, "prepare")).status).toBe(409);
  const second = await (await create()).json();
  await act(second, "claim");
  await permission(req("a", { deviceId: host, streamingAllowed: false }, "PATCH"));
  expect((await act(second, "prepare")).status).toBe(409);
  await permission(req("a", { deviceId: host, streamingAllowed: true }, "PATCH"));
});
it("expires unclaimed work without waiting for TTL cleanup and protects old requests", async () => {
  const row = await (await create()).json();
  await RemotePlaySession.updateOne({ _id: row.id }, { $set: { deadline: new Date(0) } });
  expect((await act(row, "claim")).status).toBe(410);
  const second = await (await create()).json();
  expect((await act(second, "cancel", "b")).ok).toBe(true);
  expect((await POST(req("b", { hostDeviceId: host, clientDeviceId: client, gameSlug: "sample" }))).status).toBe(
    426,
  );
});
