import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { POST as agent } from "@/app/api/hosting/self-hosted/agent/route";
import { POST as manager } from "@/app/api/hosting/self-hosted/route";
import {
  GET as licenses,
  POST as admin,
} from "@/app/api/admin/hosting/self-hosted/route";
import { initialize } from "./registry";
import User from "@/lib/models/User";

const who = vi.hoisted(() => ({ id: "", admin: false }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => who.id }));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminViewSession: async () => ({
    session: { user: { role: who.admin ? "admin" : "admin_viewer" } },
  }),
  requireAdminSession: async () =>
    who.admin
      ? { session: { user: { id: "test-admin" } } }
      : { error: new Response(null, { status: 403 }) },
}));
let db: MongoMemoryServer;
beforeAll(async () => {
  db = await MongoMemoryServer.create({ binary: { version: "8.2.11" } });
  await mongoose.connect(db.getUri());
  await initialize();
  const user = await User.collection.insertOne({
    username: "Pilot",
    usernameNormalized: "pilot",
  });
  who.id = String(user.insertedId);
}, 60000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await mongoose.disconnect();
  await db?.stop();
});
const req = (body: unknown, key = "") =>
  new Request("https://localhost/test", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + key,
    },
    body: JSON.stringify(body),
  });
it("keeps gates closed and runs a scoped job through the exact enrollment, queue and result handlers", async () => {
  vi.stubEnv("SELF_HOSTED_PRIVATE_TEST", "0");
  expect((await manager(req({ op: "list" }))).status).toBe(404);
  expect((await agent(req({}))).status).toBe(404);
  vi.stubEnv("SELF_HOSTED_PRIVATE_TEST", "1");
  const grant = { op: "grant", user: "@Pilot", limit: 1 };
  expect((await admin(req(grant))).status).toBe(403);
  who.admin = true;
  expect((await admin(req(grant))).status).toBe(200);
  const { token } = await (await manager(req({ op: "issue" }))).json();
  const identity = randomBytes(32).toString("hex");
  const pair = { op: "pair", identity, name: "Pilot" };
  vi.stubEnv("SELF_HOSTED_FORGE", "0");
  expect((await manager(req({ op: "issue" }))).status).toBe(404);
  const { id } = await (await agent(req(pair, token))).json();
  vi.stubEnv("SELF_HOSTED_FORGE", "1");
  expect(id).toBeTruthy();
  who.admin = false;
  const listing = await licenses();
  expect(listing.headers.get("cache-control")).toContain("no-store");
  const view = await listing.json();
  expect(view.canManage).toBe(false);
  const account = view.accounts.find(
    (a: { owner: string }) => a.owner === who.id,
  );
  expect(account.username).toBe("Pilot");
  expect(account.machines[0].id).toBe(id);
  expect(account.machines[0]).not.toHaveProperty("credential");
  expect(account).not.toHaveProperty("pending");
  expect((await admin(req(grant))).status).toBe(403);
  who.admin = true;
  expect((await (await licenses()).json()).canManage).toBe(true);
  vi.stubEnv("SELF_HOSTED_PRIVATE_TEST", "0");
  expect((await (await licenses()).json()).accounts).toEqual([]);
  vi.stubEnv("SELF_HOSTED_PRIVATE_TEST", "1");
  expect((await agent(req(pair, token))).status).toBe(403);
  expect(
    await (await agent(req({ ...pair, recover: true }, token))).json(),
  ).toEqual({ id });
  expect(
    (
      await agent(
        req({ ...pair, recover: true, identity: "e".repeat(64) }, token),
      )
    ).status,
  ).toBe(403);
  expect((await agent(req({ op: "poll", id }, token))).status).toBe(403);
  const key = randomUUID();
  expect(
    (
      await manager(
        req({ op: "enqueue", id, key, action: { action: "status" } }),
      )
    ).status,
  ).toBe(200);
  const { job } = await (await agent(req({ op: "poll", id }, identity))).json();
  expect(job.key).toBe(key);
  let output = { online: true, players: 0, bots: 2, map: "oa_dm3", free: 1024 };
  if (process.env.PLAYBOUND_LOCAL_TEST === "1") {
    const code =
      readFileSync(
        "../launcher/services/selfHosted/connector.py",
        "utf8",
      ).replace("if __name__ == '__main__':", "if False:") +
      "\nprint(json.dumps(execute(" +
      JSON.stringify(job) +
      ")))";
    const result = spawnSync(
      "wsl.exe",
      [
        "-d",
        "PlayBound-Test-Host",
        "-u",
        "pbhost",
        "--cd",
        "/",
        "--exec",
        "python3",
        "-",
      ],
      { input: code, encoding: "utf8", windowsHide: true, timeout: 15000 },
    );
    expect(result.status).toBe(0);
    output = JSON.parse(result.stdout);
    expect(output.online).toBe(true);
  }
  const ack = { op: "ack", id, key, ok: true, output };
  expect((await agent(req(ack, identity))).status).toBe(403);
  expect((await agent(req(ack, job.lease))).status).toBe(200);
  const lookup = { op: "result", id, key };
  expect(await (await manager(req(lookup))).json()).toEqual({
    state: "done",
    output,
  });
  const owner = who.id;
  who.id = "other";
  expect((await manager(req(lookup))).status).toBe(409);
  who.id = owner;
  expect((await manager(req({ op: "disconnect", id }))).status).toBe(200);
  expect((await agent(req({ op: "poll", id }, identity))).status).toBe(403);
}, 30000);

it("binds a cloud seat to one owner and instance address before polling", async () => {
  vi.stubEnv("SELF_HOSTED_PRIVATE_TEST", "1");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("SELF_HOSTED_LIGHTSAIL", "0");
  const { grant, list, reserveCloud, disconnect } = await import("./registry");
  const previous = who.id;
  who.id = new mongoose.Types.ObjectId().toString();
  try {
    await grant(who.id, 1, "admin");
    const id = randomUUID(),
      identity = randomBytes(32).toString("hex");
    const reserve = () =>
      manager(req({ op: "reserveCloud", id, os: "ubuntu" }));
    expect((await reserve()).status).toBe(404);
    vi.stubEnv("SELF_HOSTED_LIGHTSAIL", "1");
    expect((await reserve()).status).toBe(200);
    expect((await reserve()).status).toBe(200);
    expect((await manager(req({ op: "issue" }))).status).toBe(409);
    vi.stubEnv("SELF_HOSTED_LIGHTSAIL", "0");
    expect((await reserve()).status).toBe(404);
    const claim = (ip: string, k = identity) => {
      const r = req({ op: "cloud", id }, k);
      r.headers.set("x-real-ip", ip);
      return agent(r);
    };
    expect((await claim("192.0.2.1")).status).toBe(403);
    const bind = (ip: string) => manager(req({ op: "bindCloud", id, ip }));
    expect((await bind("192.0.2.1")).status).toBe(200);
    expect((await bind("192.0.2.2")).status).toBe(409);
    expect((await claim("192.0.2.2")).status).toBe(403);
    expect((await claim("192.0.2.1")).status).toBe(200);
    expect((await claim("192.0.2.1")).status).toBe(200);
    expect((await claim("192.0.2.1", "f".repeat(64))).status).toBe(403);
    expect((await agent(req({ op: "poll", id }, identity))).status).toBe(200);
    expect((await list(who.id)).machines[0].pairedAt).toBeTruthy();
    await disconnect(who.id, id);
    expect((await claim("192.0.2.1")).status).toBe(403);
    await reserveCloud(
      who.id,
      randomUUID(),
      "windows",
      new Date(Date.now() - 31 * 60000),
    );
    expect((await list(who.id)).machines).toHaveLength(0);
  } finally {
    who.id = previous;
    vi.unstubAllEnvs();
  }
});

it("journals only owned deployments and preserves cleanup after enrollment closes", async () => {
  const { POST: orbit } = await import("@/app/api/hosting/orbit/route");
  const { grant, reserveCloud } = await import("./registry");
  const previous = who.id;
  const alice = new mongoose.Types.ObjectId().toString();
  who.id = alice;
  vi.stubEnv("SELF_HOSTED_MANAGEMENT", "1");
  vi.stubEnv("SELF_HOSTED_LIGHTSAIL", "1");
  try {
    await grant(alice, 1, "admin");
    const inventory = async () =>
      (await orbit(req({ op: "inventory" }))).json();
    const { scope, available } = await inventory();
    expect(available).toBe(true);
    const id = randomUUID();
    const entry = {
      id,
      os: "ubuntu",
      name: "pb-" + id,
      zone: "us-east-1a",
      region: "us-east-1",
      account: "123456789012",
      ip: "192.0.2.1",
      stage: "Awaiting AWS confirmation",
      plan: { ram: 4, cpu: 2, ssd: 60, id: "small", usd: 30 },
      image: "ubuntu_24_04",
    };
    const save = { op: "save", scope, revision: null, entry };
    expect((await orbit(req(save))).status).toBe(409);
    await reserveCloud(alice, id, "ubuntu");
    expect(
      (
        await orbit(
          req({ ...save, entry: { ...entry, credentials: "forbidden" } }),
        )
      ).status,
    ).toBe(400);
    const { revision } = await (await orbit(req(save))).json();
    expect(revision).toBeTruthy();
    vi.stubEnv("SELF_HOSTED_LIGHTSAIL", "0");
    expect((await inventory()).entries).toHaveLength(1);
    who.id = previous;
    expect((await inventory()).entries).toHaveLength(0);
    expect(
      (await orbit(req({ op: "complete", id, scope, revision }))).status,
    ).toBe(409);
    who.id = alice;
    expect(
      (
        await orbit(
          req({
            ...save,
            revision,
            entry: { ...entry, account: "222222222222" },
          }),
        )
      ).status,
    ).toBe(409);
    expect((await manager(req({ op: "releaseCloud", id, scope }))).status).toBe(
      200,
    );
    expect(
      (await orbit(req({ op: "complete", id, scope, revision }))).status,
    ).toBe(200);
    expect((await inventory()).entries).toHaveLength(0);
  } finally {
    who.id = previous;
    vi.unstubAllEnvs();
  }
});
