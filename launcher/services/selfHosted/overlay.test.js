const test = require("node:test");
const assert = require("node:assert/strict");
const { createMachineOverlay } = require("./overlay");

test("agent catalogs and browser copies match", () => {
  const {
    js,
    outputs,
    agents,
    embedded, forgeEmbedded, optionalPath, optionalJSON,
  } = require("../../scripts/sync-host-games.cjs");
  const read = (f) =>
    require("node:fs").readFileSync(f, "utf8").replaceAll("\r", "");
  for (const file of outputs) assert.equal(read(file), js);
  for (const file of agents) assert.ok(read(file).includes(embedded));
  assert.ok(read(agents[1]).includes(forgeEmbedded));
  assert.equal(read(optionalPath), optionalJSON);
});
test("world snapshots are offered only while stopped", async () => {
  let online = true;
  const service = createMachineOverlay({
    list: async () => ({
      machines: [
        {
          id: "a",
          name: "My machine",
          pairedAt: true,
          capabilities: { games: ["luanti"], rooms: 2, settingsV1: true },
        },
      ],
    }),
    run: async () => ({
      online,
      worldReady: true,
      backup: true,
      limit: 8,
      port: 30000,
    }),
  });
  await service.select({ id: "a", game: "luanti", room: 1 });
  const { id } = service.context(["luanti"]);
  const live = await service.request(id, "overlay");
  assert.equal(live.maps, false);
  assert.ok(!live.permissions.includes("server:backup"));
  assert.ok((await service.request(id, "change", "dm1")).error);
  online = false;
  const stopped = await service.request(id, "overlay");
  assert.ok(
    stopped.permissions.includes("server:backup") &&
      stopped.permissions.includes("server:restore"),
  );
});
test("DDNet overlay cannot target the base game and vice versa", async () => {
  const service = createMachineOverlay({
    list: async () => ({
      machines: [
        {
          id: "abc",
          pairedAt: new Date(),
          capabilities: { games: ["teeworlds", "teeworlds:ddnet"], rooms: 2 },
        },
      ],
    }),
  });
  const active = new Map([["teeworlds", { editionSlug: "ddnet" }]]);
  await service.select({ id: "abc", game: "teeworlds:ddnet", room: 2 });
  assert.equal(service.context(["teeworlds"]), null);
  assert.equal(service.context(["teeworlds"], active).gameSlug, "teeworlds");
  await service.select({ id: "abc", game: "teeworlds", room: 1 });
  assert.equal(service.context(["teeworlds"], active), null);
});
test("overlay commands stay bound to a paired machine, game and room", async () => {
  const calls = [];
  const service = createMachineOverlay({
    list: async () => ({
      machines: [
        {
          id: "abc",
          name: "Home",
          pairedAt: new Date(),
          capabilities: { games: ["openarena", "teeworlds"], rooms: 2 },
        },
      ],
    }),
    run: async (id, action) => {
      calls.push({ id, action });
      return { online: true, map: "dm1", port: 8304 };
    },
  });
  const pick = { id: "abc", game: "teeworlds", room: 2 };
  await assert.rejects(service.select({ ...pick, id: "unknown" }));
  await assert.rejects(service.select({ ...pick, room: 3 }));
  await service.select(pick);
  assert.equal(service.context(["openarena"]), null);
  const { id } = service.context(["teeworlds"]);
  assert.equal((await service.request(id, "overlay")).status.port, 8304);
  assert.equal((await service.request(id, "maps")).options.length, 7);
  assert.ok((await service.request(id, "change", "oa_dm1")).error);
  await service.request(id, "change", "dm2");
  assert.deepEqual(calls.at(-1), {
    id: "abc",
    action: { action: "map", game: "teeworlds", room: 2, map: "dm2" },
  });
  await service.select({ ...pick, game: "openarena" });
  assert.ok((await service.request(id, "stop")).error);
  assert.equal(calls.length, 3);
});

test("room controls bind limits, backups and player handles to the selected machine", async () => {
  const actions = [];
  const service = createMachineOverlay({
    list: async () => ({
      machines: [
        {
          id: "a",
          pairedAt: true,
          name: "My machine",
          capabilities: {
            games: ["openarena"],
            settingsV1: true,
            rosterV1: true,
            rooms: 2,
          },
        },
      ],
    }),
    run: async (id, action) => {
      actions.push(action);
      return { online: false, limit: 8, backup: true };
    },
  });
  await service.select({ id: "a", room: 2, game: "openarena" });
  const target = service.context(["openarena"]).id;
  const summary = await service.request(target, "overlay");
  assert.equal(summary.values.limit, 8);
  assert.ok(summary.permissions.includes("server:restore"));
  assert.ok((await service.request(target, "configure", 0)).error);
  assert.ok((await service.request(target, "kick", "1; quit")).error);
  assert.equal(actions.length, 1);
  await service.request(target, "configure", 6);
  assert.deepEqual(actions.at(-1), {
    action: "configure",
    game: "openarena",
    room: 2,
    limit: 6,
  });
  await service.request(target, "kick", "a".repeat(32));
  assert.equal(actions.at(-1).player, "a".repeat(32));
});

test("private room with revoked approval only offers shutdown", async () => {
  let phase = "blocked";
  const service = createMachineOverlay({
    list: async () => ({machines: [{
      id:"a", name:"Pilot", pairedAt:true,
      capabilities:{games:["aneurism-iv"], system:"ubuntu", rooms:1},
    }]}),
    run: async () => ({online:false,phase,port:27700}),
  });
  await service.select({id:"a",game:"aneurism-iv",room:1});
  const {id} = service.context(["aneurism-iv"]);
  assert.deepEqual((await service.request(id,"overlay")).permissions,["server:stop"]);
  phase = "stopping";
  assert.deepEqual((await service.request(id,"overlay")).permissions,[]);
});
