"use strict";
/**
 * Mod downloads show the same progress as game installs: they run as a task
 * in the install queue, and a host with no Content-Length still fills the bar
 * from the size the resolver or catalog knows.
 *
 * Run: node --test services/modInstallProgress.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { toQueueSnapshot } = require("./installQueueView");
const { createTransferMeter } = require("./transferMeter");
const { writeDownloadBody } = require("./downloadBody");

const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");

function extract(name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.ok(start >= 0, `${name} not found`);
  return source.slice(start, source.indexOf("\n}", start) + 2);
}

test("finishing a base install keeps newer Pulse and speed settings", () => {
  let saved = {pendingModSlug:"first",pendingModBaseSlug:"base",playExperience:{pulse:false,rate:5}};
  const context={loadSettings:()=>structuredClone(saved),saveSettings:value=>{saved=value;}};
  vm.runInNewContext(extract("clearPendingMod"),context);
  context.clearPendingMod("previous");
  assert.equal(saved.pendingModSlug,"first");
  assert.equal(context.clearPendingMod("first"),true);
  assert.equal(context.clearPendingMod("first"),false);
  assert.equal(saved.pendingModBaseSlug,undefined);
  assert.deepEqual(saved,{playExperience:{pulse:false,rate:5}});
});

test("only a matching active archive gets Pulse, and background jobs still wait without it", async () => {
  const abortController = new AbortController();
  const task = {slug:"mod", baseGameSlug:"base", pulseEligible:true, abortController};
  const playing = new Set(["other"]);
  const calls = [];
  const context = {
    activeInstallTask:task, activeLaunches:new Map(), backgroundInstallActive:false,
    experience:{
      running:slug=>playing.has(slug), playing:()=>playing.size>0,
      transfer:{gate:async (_bytes,_signal,eligible)=>calls.push(eligible)}
    },
    setTimeout(resolve,ms){assert.equal(ms,500);calls.push("wait");playing.clear();resolve();}
  };
  vm.runInNewContext(extract("backgroundDownloadGate"),context);
  const gate = slug=>context.backgroundDownloadGate(1024,abortController.signal,slug);
  await gate("mod");
  await gate(); // launch prerequisite sharing the downloader
  await gate("different");
  await context.backgroundDownloadGate(1024,new AbortController().signal,"mod");
  playing.add("base");await gate("mod");playing.delete("base");
  playing.add("mod");await gate("mod");playing.delete("mod");
  task.pulseEligible=false;await gate("mod");
  context.backgroundInstallActive=true;
  await gate("mod");
  assert.deepEqual(calls,[true,false,false,false,false,false,false,"wait",false]);
});

function queueContext(inner) {
  const progress = [];
  const context = {
    console, Promise, AbortController, Error, Date, String, Math,
    installQueue: [], toQueueSnapshot, updateInstallProgress: require("./installProgress").updateInstallProgress,
    progress, inner, experience:{holding:()=>false},
  };
  vm.createContext(context);
  vm.runInContext(`
    let activeInstallTask = null;
    let activeDownloadSignal = null;
    let installQueueTail = Promise.resolve();
    const modQueueJobs = new Map();
    function getInstallQueueSnapshot() { return toQueueSnapshot({ activeTask: activeInstallTask, tasks: installQueue }); }
    function broadcastInstallQueue() {}
    ${extract("waitBetweenInstalls")}
    async function placeModFilesInner(...args) { return inner(...args, { activeInstallTask, activeDownloadSignal }); }
    ${extract("sendProgress").replace("if (win && !win.isDestroyed()) {", "progress.push(enriched); if (false) {")}
    ${extract("placeModFiles")}
    this.placeModFiles = placeModFiles;
    this.sendProgress = sendProgress;
    this.state = () => ({ activeInstallTask, installQueue });
    this.setActive = (task) => { activeInstallTask = task; };
  `, context);
  return context;
}

test("a mod install is the active queue task, so its progress carries its title", async () => {
  let seen;
  const ctx = queueContext(async (_slug, _install, _dir, live) => {
    seen = live;
    ctx.sendProgress({ phase: "downloading", received: 50, total: 200 });
    return { status: "installed" };
  });
  const result = await ctx.placeModFiles("cool-mod", { title: "Cool Mod" }, null);
  assert.equal(result.status, "installed");
  assert.equal(seen.activeInstallTask.title, "Cool Mod");
  assert.ok(seen.activeDownloadSignal, "Cancel must be able to abort the mod download");
  const downloading = ctx.progress.find((p) => p.phase === "downloading");
  assert.equal(downloading.title, "Cool Mod");
  assert.equal(downloading.queue.active.received, 50);
  assert.equal(downloading.queue.active.total, 200);
  assert.equal(downloading.queue.active.pct, 18);
  assert.equal(ctx.progress.at(-1).installPercent, 100);
  assert.equal(ctx.state().activeInstallTask, null);
  assert.equal(ctx.state().installQueue.length, 0);
});

test("a mod waits for a running game install instead of writing into its progress", async () => {
  const order = [];
  const ctx = queueContext(async () => { order.push("mod"); return { status: "installed" }; });
  let finishGame;
  const game = { slug: "game", title: "Game", finished: new Promise((r) => { finishGame = r; }) };
  ctx.state().installQueue.push(game);
  ctx.setActive(game);
  const job = ctx.placeModFiles("cool-mod", { title: "Cool Mod" }, null);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(order, []);
  assert.equal(ctx.progress.at(-1).phase, "queued");
  ctx.state().installQueue.splice(0, 1);
  ctx.setActive(null);
  finishGame();
  await job;
  assert.deepEqual(order, ["mod"]);
});

test("a cancelled mod download leaves the queue and is not reported as a failure", async () => {
  const ctx = queueContext(async (_s, _i, _d, live) => {
    live.activeInstallTask.cancelled = true;
    throw new Error("Download cancelled");
  });
  await assert.rejects(ctx.placeModFiles("cool-mod", { title: "Cool Mod" }, null), (err) => err.code === "INSTALL_CANCELLED");
  assert.equal(ctx.progress.some((p) => p.phase === "error"), false);
  assert.equal(ctx.state().installQueue.length, 0);
});

test("a download without Content-Length fills the bar from the expected size", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-mod-progress-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const progress = [];
  const chunk = new Uint8Array(1000);
  let now = 0;
  const context = {
    fs, fsp: fs.promises, path, Number, Math, String, URL, Error, console,
    createTransferMeter, writeDownloadBody,
    Date: { now: () => (now += 300) },
    activeDownloadSignal: null, backgroundInstallActive:false, experience:{transfer:require("./transferPolicy").transfers(()=>({}))},
    assertDownloadUrl: (u) => u,
    sourceForgeRedirect: async () => null,
    sendProgress: (p) => progress.push(p),
    fetch: async () => ({
      ok: true, status: 200,
      headers: new Map([["content-type", "application/zip"]]),
      body: new ReadableStream({
        start(c) { for (let i = 0; i < 6; i++) c.enqueue(chunk); c.close(); },
      }),
    }),
  };
  vm.createContext(context);
  vm.runInContext(`${extract("backgroundDownloadGate")}; ${extract("downloadTo")}; this.downloadTo = downloadTo;`, context);
  await context.downloadTo("https://example.test/mod.zip", path.join(dir, "mod.zip"), 1, null, 4000);
  const ticks = progress.filter((p) => p.phase === "downloading");
  assert.equal(ticks[0].total, 4000, "the bar has a size from the start");
  for (const p of ticks) assert.ok(p.received <= p.total, `${p.received} > ${p.total}`);
  assert.ok(ticks.slice(1, -1).some((p) => p.received / p.total < 1 && p.received / p.total > 0));
  const last = ticks.at(-1);
  assert.equal(last.received, 6000);
  assert.equal(last.total, 6000, "the final event reports the true size");
});

test("one install meter spans the main archive, game assets, add-ons and final checks", async () => {
  const ctx = queueContext(async () => {
    const send = ctx.sendProgress;
    send({ phase: "resolving", packageCount: 3 });
    for (const addon of [null, "Game Assets", "Extra maps"]) {
      if (addon) send({ phase: "downloading", addon, nextPackage: true });
      send({ phase: "downloading", received: 0, total: 0 });
      send({ phase: "downloading", received: 60, total: 100, bytesPerSecond: 5, etaMs: 8000 });
      // A retry on a mirror can discover a different length.
      send({ phase: "downloading", received: 0, total: 120 });
      send({ phase: "downloading", received: 120, total: 120, etaMs: 0 });
      send({ phase: "extracting" });
      send({ phase: "extracting", pct: 50 });
      send({ phase: "extracting", pct: 100 });
      send({ phase: "done" });
    }
    send({ phase: "finalizing" });
    return { status: "installed" };
  });
  await ctx.placeModFiles("mod", { title: "Multi-file test" });
  const values = ctx.progress.map(p => p.installPercent);
  assert.deepEqual(values, [...values].sort((a,b) => a-b));
  assert.deepEqual(values.slice(-2), [99,100]);
  assert.equal(values.filter(v => v === 100).length, 1);
  assert.equal(ctx.progress.filter(p => p.phase === "done").length, 1);
  for (const p of ctx.progress) {
    assert.equal(p.installPercent, p.queue.active.pct);
    if (p.phase === "extracting") {
      assert.equal(p.queue.active.total, 0);
      assert.equal(p.queue.active.etaMs, null);
      assert.equal(p.queue.active.bytesPerSecond, null);
    }
  }
  const unpacked = ctx.progress.filter(p => p.phase === "extracting" && p.pct === 100);
  assert.deepEqual(unpacked.map(p => p.queue.active.addon), [null, "Game Assets", "Extra maps"]);
  assert.deepEqual(unpacked.map(p => p.installPercent), [32, 64, 97]);
});

test("a queued edition or a failed final check cannot complete another install", async () => {
  const ctx = queueContext(async () => {
    ctx.sendProgress({ phase: "downloading", received: 100, total: 100 });
    ctx.sendProgress({ phase: "queued", slug: "same" });
    ctx.sendProgress({ phase: "done", slug: "different" });
    ctx.sendProgress({ phase: "extracting", pct: 100 });
    ctx.sendProgress({ phase: "done" });
    throw Error("Missing executable");
  });
  await assert.rejects(ctx.placeModFiles("same", {}), /Missing executable/);
  for (const phase of ["queued","done"]) {
    const event = ctx.progress.find(p => p.phase === phase);
    assert.equal(event.installPercent, undefined);
    assert.equal(event.queue.active.phase, "downloading");
  }
  assert.equal(ctx.progress.at(-1).phase, "error");
  assert.ok(ctx.progress.every(p => p.queue.active.pct < 100));
});
