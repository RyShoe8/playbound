import { beforeAll, afterAll, it, expect } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import {
  initialize,
  report,
  partyServer,
  plans,
  grant,
  issue,
  enroll,
  list,
  enqueue,
  poll,
  complete,
  disconnect,
  Accounts,
} from "./registry";
it("only offers Windows world imports reported by the connected host", async () => {
  const owner = key(), agent = key();
  await grant(owner,1,"admin");
  const id = await enroll(await issue(owner),agent,"Windows host");
  const ports = {
      "battlefield-1942-anthology":14567, trackmania:23520,
      "deus-ex-goty-edition:hx-coop":7790, "medal-of-honor-allied-assault":12203, "re-volt-rvgl:rvgl-online":2310,
      "team-fortress-2:open-fortress":27150,"team-fortress-2:tf2-classified":28470, triplea:3303, "ark-survival-evolved":32970, "renegade-x":28500, "team-fortress-2":27015, "goldeneye-source":27120, "unreal-tournament":27770, rust:32950, "7-days-to-die":32500,
      "dont-starve-together":10999, "project-zomboid":32801, palworld:33010, satisfactory:32777, enshrouded:33130 };
  for (const game of Object.keys(ports) as (keyof typeof ports)[]) {
    const caps = {system:"windows" as const,games:[game],rooms:1,free:700000000};
    const action = {action:"start",game};
    await poll(id,agent,new Date(),{...caps,games:["openarena"]});
    await expect(enqueue(owner,id,action)).rejects.toThrow();
    await poll(id,agent,new Date(),caps);
    await enqueue(owner,id,action);
    const job = await poll(id,agent,new Date(),caps);
    expect(job?.payload).toMatchObject(action);
    const output = report.parse({online:true,port:ports[game],map:null,players:null,bots:null,free:1234});
    if (!job?.lease) throw new Error("Expected a leased start request");
    await complete(id,job.key,job.lease,true,new Date(),output);
  }
});
let db: MongoMemoryServer;
const key = () => randomBytes(32).toString("hex");
beforeAll(async () => {
  db = await MongoMemoryServer.create({ binary: { version: "8.2.11" } });
  await mongoose.connect(db.getUri());
  await initialize();
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
it("only shares addresses with the owner for current guests on the requested Orbit room", async () => {
  const { guestRequest, guestReview } = await import("./guestAccess");
  const { default: Party } = await import("../models/Party");
  const owner = new mongoose.Types.ObjectId(),
    guest = new mongoose.Types.ObjectId(),
    party = new mongoose.Types.ObjectId();
  const accessId = crypto.randomUUID(),
    ip = "203.0.113.13";
  await grant(String(owner), 1, "admin");
  const id = await enroll(await issue(String(owner)), key(), "Cloud");
  await Accounts.updateOne(
    { owner: String(owner) },
    {
      $set: {
        "machines.0.cloud": "ubuntu",
        "machines.0.expectedIp": "203.0.113.11",
      },
    },
  );
  await Party.collection.insertOne({
    _id: party,
    status: "forming",
    leaderId: owner,
    visibility: "friends",
    hostMode: "public",
    members: [{ userId: guest }],
    publicServer: {
      orbitMachine: id,
      accessId,
      host: "203.0.113.11",
      port: 30000,
    },
  });
  const request = (address: string | null) =>
    guestRequest(String(guest), String(party), accessId, address);
  const read = () => guestReview(String(owner), id, 30000);
  await expect(
    guestRequest(String(owner), String(party), accessId, ip),
  ).rejects.toThrow();
  await request(ip);
  expect((await read()).requests).toEqual([ip]);
  expect((await guestReview(String(guest), id, 30000)).requests).toEqual([]);
  expect((await guestReview(String(owner), id, 30001)).requests).toEqual([]);
  await request(null);
  expect((await read()).requests).toEqual([]);
  await request(ip);
  await Party.collection.updateOne({ _id: party }, { $set: { members: [] } });
  expect((await read()).requests).toEqual([]);
  await expect(request(ip)).rejects.toThrow();
});

it("routes Luanti parties to the verified world port and refuses map switching", async () => {
  const owner = key(),
    agent = key();
  await grant(owner, 1, "admin");
  const id = await enroll(await issue(owner), agent, "Home");
  const caps = {
    games: ["luanti" as const],
    rooms: 10,
    free: 123,
    settingsV1: true as const,
  };
  const check = () => poll(id, agent, new Date(), caps, "203.0.113.11");
  await check();
  const room = { game: "luanti", room: 10 };
  await expect(
    enqueue(owner, id, { ...room, action: "map", map: "world" }),
  ).rejects.toThrow();
  const job = await enqueue(owner, id, { ...room, action: "start" });
  const claim = await check();
  await complete(id, job.key, claim!.lease!, true, new Date(), {
    online: true,
    port: 30009,
    limit: 8,
    map: "world",
    worldReady: true,
    backup: false,
    players: null,
    bots: null,
    free: 123,
  });
  expect(await partyServer(owner, "luanti", job.key)).toMatchObject({
    server: { port: 30009 },
    limit: 8,
  });
});

it("binds DDNet invites to the verified edition and room, not base Teeworlds", async () => {
  const owner = key(),
    agent = key();
  await grant(owner, 1, "admin");
  const id = await enroll(await issue(owner), agent, "Race");
  const caps = { games: ["teeworlds:ddnet" as const], rooms: 10, free: 123 };
  const check = () => poll(id, agent, new Date(), caps, "203.0.113.11");
  await check();
  const job = await enqueue(owner, id, {
    action: "start",
    game: "teeworlds:ddnet",
    room: 2,
    map: "Gold Mine",
  });
  const claim = await check();
  await complete(id, job.key, claim!.lease!, true, new Date(), {
    online: true,
    port: 28461,
    limit: 8,
    map: "Gold Mine",
    players: 0,
    bots: null,
    free: 123,
  });
  expect(await partyServer(owner, "teeworlds", job.key)).toBeNull();
  expect(await partyServer(owner, "teeworlds:ddnet", job.key)).toBeNull();
  expect(await partyServer(owner, "teeworlds", job.key, "ddnet")).toMatchObject(
    { server: { port: 28461 }, limit: 8 },
  );
});

it("requires a verified live room before creating a friends party and gates settings on the host", async () => {
  const owner = key(),
    agent = key();
  await grant(owner, 1, "admin");
  const id = await enroll(await issue(owner), agent, "Home");
  const command = { action: "configure", game: "teeworlds", room: 2, limit: 8 };
  await expect(enqueue(owner, id, command)).rejects.toThrow();
  const caps = {
    games: ["teeworlds" as const],
    rooms: 2,
    settingsV1: true as const,
    free: 1000,
  };
  await poll(id, agent, new Date(), caps, "203.0.113.11");
  for (const invalid of [
    { limit: 17 },
    { limit: 0 },
    { map: "dm1" },
    { action: "status" },
  ])
    await expect(
      enqueue(owner, id, { ...command, ...invalid }),
    ).rejects.toThrow();
  const job = await enqueue(owner, id, {
    action: "start",
    game: "teeworlds",
    room: 2,
  });
  const claimed = await poll(id, agent, new Date(), caps, "203.0.113.11");
  await complete(id, job.key, claimed!.lease!, true, new Date(), {
    online: true,
    port: 8304,
    limit: 8,
    map: "dm1",
    backup: true,
    players: null,
    bots: null,
    free: 123,
  });
  expect(await partyServer(owner, "teeworlds", job.key)).toMatchObject({
    server: { port: 8304, host: "203.0.113.11" },
    limit: 8,
  });
  expect(await partyServer(owner, "openarena", job.key)).toBeNull();
  expect(await partyServer("other", "teeworlds", job.key)).toBeNull();
  await enqueue(owner, id, { action: "stop", game: "teeworlds", room: 2 });
  expect(await partyServer(owner, "teeworlds", job.key)).toBeNull();
  await enqueue(owner, id, command);
});
it("recovers an interrupted pairing without admitting a second machine", async () => {
  const owner = key(),
    agent = key();
  await grant(owner, 1, "admin");
  const token = await issue(owner);
  const id = await enroll(token, agent, "PC");
  await expect(enroll(token, agent, "PC")).rejects.toThrow();
  expect(await enroll(token, agent, "PC", new Date(), true)).toBe(id);
  await expect(enroll(token, key(), "PC", new Date(), true)).rejects.toThrow();
  await expect(
    enroll(token, agent, "PC", new Date(Date.now() + 121000), true),
  ).rejects.toThrow();
  expect((await list(owner)).machines).toHaveLength(1);
  await disconnect(owner, id);
  await expect(enroll(token, agent, "PC", new Date(), true)).rejects.toThrow();
});
it.each(plans)(
  "admission is atomic at $machines machines",
  async ({ machines }) => {
    const owner = key();
    await grant(owner, machines, "admin");
    for (let i = 0; i < machines - 1; i++)
      await enroll(await issue(owner), key(), "Ubuntu");
    const token = await issue(owner);
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => enroll(token, key(), "Final")),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const all = await list(owner);
    expect(all.machines.length).toBe(machines);
    expect(JSON.stringify(all)).not.toContain("credential");
    await expect(issue(owner)).rejects.toThrow();
    await disconnect(owner, all.machines[0].id);
    await expect(enroll(token, key(), "Replay")).rejects.toThrow();
    await enroll(await issue(owner), key(), "Replacement");
  },
);
it("expires codes, isolates accounts, rejects revoked credentials and filters commands", async () => {
  const owner = key(),
    agent = key();
  await grant(owner, 1, "admin");
  await expect(
    enroll(await issue(owner, new Date(0)), agent, "Late"),
  ).rejects.toThrow();
  const id = await enroll(await issue(owner), agent, "Local");
  await expect(enqueue("other", id, { action: "start" })).rejects.toThrow();
  await expect(disconnect("other", id)).rejects.toThrow();
  await expect(
    enqueue(owner, id, { action: "map", map: "invalid" }),
  ).rejects.toThrow();
  await expect(
    enqueue(owner, id, { action: "start", command: "no" }),
  ).rejects.toThrow();
  await expect(poll(id, key())).rejects.toThrow();
  const job = await enqueue(owner, id, { action: "start" });
  const claimed = await poll(id, agent);
  expect(claimed?.key).toBe(job.key);
  expect(await poll(id, agent)).toBeNull();
  await disconnect(owner, id);
  await expect(complete(id, job.key, claimed!.lease!, true)).rejects.toThrow();
  await expect(poll(id, agent)).rejects.toThrow();
});
it("retries the same job after a lost connection, rejects late completions, and never replays completed work", async () => {
  const owner = key(),
    agent = key();
  await grant(owner, 1, "admin");
  const id = await enroll(await issue(owner), agent, "Local");
  const job = await enqueue(owner, id, { action: "restart" });
  const first = await poll(id, agent);
  const later = new Date(Date.now() + 46000);
  const retry = await poll(id, agent, later);
  expect(retry?.key).toBe(first?.key);
  await expect(
    complete(id, job.key, first!.lease!, true, later),
  ).rejects.toThrow();
  await complete(id, job.key, retry!.lease!, true, later);
  expect((await enqueue(owner, id, { action: "restart" }, job.key)).state).toBe(
    "done",
  );
  expect(await poll(id, agent, later)).toBeNull();
  await Accounts.updateOne({ owner }, { $set: { active: false } });
  await expect(poll(id, agent)).rejects.toThrow();
});

it("routes only supported games, rooms and maps and falls back safely after a connector downgrade", async () => {
  const owner = key(),
    agent = key();
  await grant(owner, 1, "admin");
  const id = await enroll(await issue(owner), agent, "Host");
  const action = { action: "start", game: "teeworlds", room: 2, map: "dm3" };
  await expect(enqueue(owner, id, action)).rejects.toThrow();
  const caps = {
    games: ["openarena", "teeworlds"] as ("openarena" | "teeworlds")[],
    rooms: 3,
    free: 700000000,
  };
  await poll(id, agent, new Date(), caps);
  expect((await list(owner)).machines[0].capabilities).toMatchObject(caps);
  for (const changes of [
    { game: "other" },
    { map: "oa_dm1" },
    { map: "dm3;quit" },
    { room: 4 },
    { room: 0 },
    { port: 1234 },
  ])
    await expect(
      enqueue(owner, id, { ...action, ...changes }),
    ).rejects.toThrow();
  const queued = await enqueue(owner, id, action);
  const leased = await poll(id, agent, new Date(), caps);
  expect(leased?.payload).toEqual(action);
  await complete(id, queued.key, leased!.lease!, true, new Date(), {
    online: true,
    map: "dm3",
    players: null,
    bots: null,
    free: 1234,
    port: 8304,
  });
  await enqueue(owner, id, action);
  expect(await poll(id, agent)).toBeNull();
  await expect(enqueue(owner, id, action)).rejects.toThrow();
});

it("binds a TES3MP invitation to the paired host's existing Morrowind room", async () => {
  const owner = key(), agent = key();
  await grant(owner, 1, "admin");
  const id = await enroll(await issue(owner), agent, "Morrowind");
  const caps = { games: ["morrowind" as const], rooms: 10, free: 123 };
  const check = () => poll(id, agent, new Date(), caps, "203.0.113.11");
  await check();
  const job = await enqueue(owner, id, {action: "start", game:"morrowind", room:1});
  const claim = await check();
  await complete(id, job.key, claim!.lease!, true, new Date(), {
    online:true, port:25565, limit:6, map:null, players:0, bots:null, free:123,
  });
  expect(await partyServer(owner,"morrowind",job.key,"tes3mp")).toMatchObject({server:{port:25565}});
  expect(await partyServer(owner,"morrowind",job.key,"openmw")).toBeNull();
});

it("keeps RVGL lobby previews private and the original party invitation valid", async () => {
  const owner = key(), agent = key();
  await grant(owner, 1, "admin");
  const id = await enroll(await issue(owner), agent, "Race server");
  const game = "re-volt-rvgl:rvgl-online" as const;
  const caps = {system:"ubuntu" as const, games:[game], rooms:1, free:2048};
  const lobby = {game, room:1, action:"rvgl", input:{type:"preview"}};
  await poll(id, agent, new Date(), caps);
  await expect(enqueue(owner, id, lobby)).rejects.toThrow();
  const check = () => poll(id, agent, new Date(), {...caps, rvglLobbyV1:true}, "203.0.113.11");
  await check();
  const status = {online:true, port:2310, map:null, players:null, bots:null, free:2048};
  const preview = {...status, frame:"/9j/2Q=="};
  const start = await enqueue(owner, id, {game, room:1, action:"start"});
  const claimed = await check();
  await expect(complete(id, start.key, claimed!.lease!, true, new Date(), preview)).rejects.toThrow();
  await complete(id, start.key, claimed!.lease!, true, new Date(), status);
  const job = await enqueue(owner, id, lobby);
  const view = await check();
  expect(view?.payload).toEqual(lobby);
  await complete(id, job.key, view!.lease!, true, new Date(), preview);
  const invite = (key: string) => partyServer(owner, "re-volt-rvgl", key, "rvgl-online");
  expect(await invite(job.key)).toBeNull();
  expect(await invite(start.key)).toMatchObject({server:{port:2310}});
});

it("uses the eight-player HX cap even if the agent only reports an online lobby", async () => {
  const owner = key(), agent = key();
  await grant(owner, 1, "admin");
  const id = await enroll(await issue(owner), agent, "DX server");
  const game = "deus-ex-goty-edition:hx-coop" as const;
  const caps = {system:"ubuntu" as const, games:[game], rooms:1, free:2048};
  const check = () => poll(id, agent, new Date(), caps, "203.0.113.11");
  await check();
  const start = await enqueue(owner, id, {game, room:1, action:"start"});
  const claimed = await check();
  await complete(id, start.key, claimed!.lease!, true, new Date(), {
    online:true, port:7790, map:"default", players:0, bots:null, free:2048,
  });
  expect(await partyServer(owner, "deus-ex-goty-edition", start.key, "playbound-hx-coop"))
    .toMatchObject({limit:8, server:{port:7790}});
});
