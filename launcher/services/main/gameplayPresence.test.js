"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { gameImages, presenceGame, presenceFields } = require("./gameplayPresence");
const slug = "monster-hunter-frontier";
test("Outpost sign-in does not count as gameplay or override an actual game", async () => {
  const launches = new Map([[slug, {}]]);
  assert.deepEqual(gameImages(slug), ["mhf-iel-cli.exe"]);
  assert.equal(await presenceGame(launches, () => false), null);
  assert.equal(await presenceGame(launches, () => true), slug);
  launches.set("openra", {});
  assert.equal(await presenceGame(launches, () => false), "openra");
  assert.deepEqual(presenceFields({ gameId: slug, status: "playing" }, null), { gameId: null, status: "online" });
  assert.equal(presenceFields({ gameId: slug, status: "installing" }, null).status, "installing");
});
test("stale checks cannot attach to another launch and ordinary games need no probe", async () => {
  const launches = new Map([[slug, {}]]);
  assert.equal(await presenceGame(launches, () => { launches.delete(slug); return true; }), null);
  launches.set("openra", {});
  assert.equal(await presenceGame(launches, () => assert.fail()), "openra");
  assert.deepEqual(gameImages("openra"), []);
});

const { createStorePresence } = require("./gameplayPresence");
const { watchStoreLaunch } = require("../storeLaunchWatch");
test("verified store sessions only count between observed start and confirmed exit", () => {
  const updates = [];
  const store = createStorePresence(() => updates.push(store.current()));
  const clients = ["Jazz2.exe"];
  for (const exe of ["GalaxyClient.exe", "steam.exe", "Jazz2.exe.bak", "", null]) {
    assert.equal(store.watch("jazz", clients, exe), null);
  }
  assert.equal(store.watch("custom", undefined, "Jazz2.exe"), null);
  const session = store.watch("jazz", clients, "C:/GOG Games/Jazz/JAZZ2.EXE");
  let tick, now = 0, running = false;
  watchStoreLaunch({ schedule: f => { tick = f; }, now: () => now,
    isRunning: () => running, onStart: session.start, onEnd: session.end });
  tick();
  assert.deepEqual(updates, []);
  running = true; tick(); tick();
  assert.deepEqual(updates, ["jazz"]);
  running = false; tick();
  now = 5000; tick();
  assert.deepEqual(updates, ["jazz", null]);
});
test("overlapping store watches cannot clear each other", () => {
  const store = createStorePresence(() => {});
  const watch = () => store.watch("game", ["game.exe"], "game.exe");
  const a = watch(), b = watch();
  a.start(); b.start(); a.end();
  assert.equal(store.current(), "game");
  b.end();
  assert.equal(store.current(), null);
});
test("direct sessions exclude publisher launchers and dedicated servers", async () => {
  const current = executable => presenceGame(new Map([["vintage-story", {
    executable, gameplayClients: ["Vintagestory.exe"]
  }]]));
  assert.equal(await current("VintagestoryServer.exe"), null);
  assert.equal(await current("setup.exe"), null);
  assert.equal(await current("C:/Games/Vintagestory.exe"), "vintage-story");
});

test("a failed process lookup never establishes a store session", () => {
  const { confirmedStoreProcess } = require("./gameplayPresence");
  assert.equal(confirmedStoreProcess({ running: false, certain: false }), false);
  assert.equal(confirmedStoreProcess({ running: true, certain: false }), false);
  assert.equal(confirmedStoreProcess({ running: true, certain: true }), true);
});

test("edition clients require real game images and exclude local imports", async () => {
  const { clientTargets } = require("./gameplayPresence");
  assert.deepEqual(clientTargets("valorant"), ["VALORANT-Win64-Shipping.exe"]);
  assert.deepEqual(clientTargets("dragons-dogma-online"), ["DDO.exe"]);
  assert.equal(clientTargets("other"), undefined);
  assert.equal(await presenceGame(new Map([["valorant", { custom: true }]])), null);
});

const clientFixtures = require("../../../platform/src/lib/data/gameplayClients.json");
const handoffFixtures = require("../../../platform/src/lib/data/gameplayHandoffs.json");
test("catalog handoffs count only the running game and stop with it", async () => {
  for (const [slug, image] of Object.entries(handoffFixtures)) {
    const clients = [image];
    const launch = { executable: "Launcher.exe", gameplayClients: clients, probeGameplayClient: true };
    const launches = new Map([[slug, launch]]);
    assert.deepEqual(gameImages(slug, clients, true), clients);
    assert.equal(await presenceGame(launches, exe => exe === launch.executable), null);
    assert.equal(await presenceGame(launches, exe => exe === image), slug);
    assert.equal(await presenceGame(launches, () => false), null);
    assert.equal(await presenceGame(launches, () => { launches.clear(); return true; }), null);
    assert.equal(await presenceGame(new Map([[slug, { ...launch, custom: true }]]), () => true), null);
    assert.deepEqual(gameImages(slug, clients), []);
    assert.deepEqual(gameImages(slug, undefined, true), []);
    const store = createStorePresence(() => {});
    assert.equal(store.watch(slug, clients, "Steam.exe"), null);
    const watch = store.watch(slug, clients, image);
    assert.equal(store.current(), null);
    watch.start();
    assert.equal(store.current(), slug);
    watch.end();
    assert.equal(store.current(), null);
  }
});
test("presence ignores invalid handoffs, shared runtimes and removed catalog rules", async () => {
  for (const items of [["Steam.exe"], ["Launcher.exe"], ["javaw.exe"], ["../abc.exe"], ["C:/Games/Foo.exe"],
    ["a*.exe"], ["a.exe", "b.exe"], ["run.exe -server"], [], [12]]) {
    assert.deepEqual(gameImages("example", items, true), []);
  }
  for (const slug of ["command-conquer-generals-zero-hour", "ark-survival-evolved", "road-rash-30th-anniversary-edition", "starcom-unknown-space", "total-annihilation-commander-pack"]) {
    const gameplayClients = clientFixtures[slug];
    const launch = { executable: "Launcher.exe", gameplayClients };
    const active = new Map([[slug, launch]]);
    assert.equal(await presenceGame(active, () => true), null);
    launch.executable = "C:/Games/" + gameplayClients[0];
    assert.equal(await presenceGame(active, () => false), slug);
  }
});
test("publisher and store handoffs require their game client", async () => {
  for (const key of ["minecraft", "dragons-dogma-online", "project-reality-bf2", "valorant"]) {
    const gameplayClients = clientFixtures[key];
    assert.deepEqual(gameImages(key, gameplayClients), gameplayClients);
    const active = new Map([[key, { executable: "Launcher.exe", gameplayClients }]]);
    assert.equal(await presenceGame(active, () => false), null);
    assert.equal(await presenceGame(active, image => image === gameplayClients[0]), key);
    assert.deepEqual(gameImages(key, ["Launcher.exe"]), []);
  }
});

test("RetroArch gameplay belongs to a live child using the selected core and ROM", async () => {
  for (const [key, file] of [["soccer-brawl", "socbrawl.zip"], ["super-sidekicks", "ssideki.zip"]]) {
    const gameplayClients = clientFixtures[key];
    const child = { exitCode: null };
    const launch = { executable: "RetroArch.exe", gameplayClients, child };
    const active = new Map([[key, launch]]);
    assert.equal(createStorePresence(() => {}).watch(key, gameplayClients, launch.executable), null);
    assert.equal(await presenceGame(active), null);
    launch.managedRom = { core: "fbneo", file: "wrong.zip" };
    assert.equal(await presenceGame(active), null);
    launch.managedRom.file = file;
    assert.equal(await presenceGame(active), key);
    child.exitCode = 0;
    assert.equal(await presenceGame(active), null);
  }
});

test("GOG gameplay requires the exact product and live primary process", async t => {
  const fs = require("node:fs/promises"), path = require("node:path");
  const { verifiedGogLaunch } = require("./gogPresence");
  const root = await fs.mkdtemp(path.join(require("node:os").tmpdir(),"pb-gog-"));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  const id = "2012333384", exe = path.join(root, "lastresort.exe");
  await fs.writeFile(exe, "");
  const write = (fields = {}) => fs.writeFile(path.join(root,"goggame-" + id + ".info"),
    JSON.stringify({gameId:id,playTasks:[{isPrimary:true,type:"FileTask",path:"lastresort.exe",...fields}]}));
  assert.equal(await verifiedGogLaunch(id, exe, []), false);
  await write();
  assert.equal(await verifiedGogLaunch("1630900859", exe, []), false);
  assert.equal(await verifiedGogLaunch(id, exe, []), true);
  for (const fields of [{path:"../lastresort.exe"},{isPrimary:false},{arguments:"other"},{path:"wrong.exe"}]) {
    await write(fields);
    assert.equal(await verifiedGogLaunch(id, exe, []), false);
  }
  const child = {pid:42, exitCode:null, signalCode:null};
  const launch = { verifiedGog:false, child };
  const active = new Map([["last-resort",launch]]);
  assert.equal(await presenceGame(active),null);
  launch.verifiedGog = true;
  assert.equal(await presenceGame(active),"last-resort");
  child.exitCode = 0;
  assert.equal(await presenceGame(active),null);
});
