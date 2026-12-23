import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { CACHE_TIER, createInstallationCache, createPreloader, releasableInstallations } from "./installationCache.js";
import { missingSteamAssetBytes } from "./steamMasterCache.js";
import { volumeIsCold } from "./provisionPrivateMaster.js";

const HOUR = 3600_000, DAY = 24 * HOUR;
function setup(t, running = []) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-cache-"));
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));
  const clock = { at: Date.UTC(2026, 11, 22) };
  const open = () => createInstallationCache({ stateDir, runningSlugs: () => running, now: () => clock.at });
  return { stateDir, clock, open, cache: open() };
}
const item = (key, changedAt = 0) => ({ key, changedAt, request: { action: "evict-depot-assets", key } });
const tier = (cache, key) => cache.report([item(key)]).items[0].tier;

test("campaign rooms retain the required layouts and Mindustry JAR without recording fake starts", t => {
  const {stateDir} = setup(t);
  const layouts = ["openra","wolfenstein-enemy-territory","factorio","unrelated"].map(key =>
    ({key,changedAt:0,request:{action:"evict-layout-assets",key}}));
  for (const campaignRooms of [true,false]) {
    const cache = createInstallationCache({stateDir,campaignRooms});
    const report = cache.report([...layouts,{key:"mindustry",changedAt:0,request:{action:"evict-cached-master",key:"mindustry"}},item("openra")]);
    const expected = campaignRooms ? CACHE_TIER.protected : CACHE_TIER.ordinary;
    assert.deepEqual(report.items.map(row => row.tier),[expected,expected,expected,CACHE_TIER.ordinary,expected,CACHE_TIER.ordinary]);
    assert.deepEqual(report.games,{});
  }
});

test("three starts in two weeks make a game popular, then it fades", t => {
  const { clock, cache, open } = setup(t);
  cache.used("team-fortress-2"); cache.used("team-fortress-2");
  assert.equal(tier(cache, "team-fortress-2"), CACHE_TIER.ordinary);
  cache.used("team-fortress-2");
  assert.equal(tier(open(), "team-fortress-2"), CACHE_TIER.popular, "demand survives an agent restart");
  clock.at += 15 * DAY;
  assert.equal(tier(cache, "team-fortress-2"), CACHE_TIER.ordinary);
});

test("running and held games are protected, including files they share", t => {
  const running = ["open-fortress"];
  const { cache, clock } = setup(t, running);
  assert.equal(tier(cache, "team-fortress-2"), CACHE_TIER.protected, "Open Fortress uses the TF2 files");
  running.length = 0;
  assert.equal(tier(cache, "team-fortress-2"), CACHE_TIER.ordinary);
  cache.hold("openra", "p1", 60);
  assert.equal(tier(cache, "openhv"), CACHE_TIER.protected, "every hosted OpenRA edition is held");
  clock.at += HOUR + 1;
  assert.equal(tier(cache, "openhv"), CACHE_TIER.ordinary);
});

test("a schedule replaces the previous one but leaves party holds alone", t => {
  const { cache, clock } = setup(t);
  cache.hold("unturned", "p1", 120);
  const until = clock.at + 30 * DAY;
  assert.deepEqual(cache.setSchedule({ holds: [{ slug: "valheim", until }, { slug: "../x", until }, { slug: "rust", until: 1 }], subscribers: ["necesse"] }), ["valheim"]);
  assert.equal(tier(cache, "valheim"), CACHE_TIER.protected);
  assert.equal(tier(cache, "necesse"), CACHE_TIER.subscriber);
  cache.setSchedule({});
  assert.equal(tier(cache, "valheim"), CACHE_TIER.ordinary, "a cancelled event releases its game");
  assert.equal(tier(cache, "unturned"), CACHE_TIER.protected);
  assert.throws(() => cache.setSchedule({ holds: "valheim" }));
});

test("a party that changes its mind lets go of the first game", async t => {
  const { cache } = setup(t);
  const calls = [];
  const preloader = createPreloader({ isCold: () => true, warm: async slug => calls.push(slug), isWanted: slug => cache.holds().some(row => row.slug === slug) });
  for (const slug of ["valheim", "necesse"]) { cache.hold(slug, "p1", 60); void preloader.add([slug]); }
  cache.hold("rust", "p2", 60);
  await preloader.add([]);
  assert.deepEqual(calls, ["necesse"]);
  assert.deepEqual(cache.holds().map(row => row.slug), ["necesse", "rust"]);
  assert.throws(() => cache.hold("rust", "../p", 60));
});

test("a schedule that stops arriving is not trusted forever", t => {
  const { cache, clock } = setup(t);
  cache.setSchedule({ holds: [{ slug: "valheim", until: clock.at + 90 * DAY }], subscribers: ["necesse"] });
  clock.at += 3 * DAY;
  assert.equal(tier(cache, "valheim"), CACHE_TIER.ordinary);
  assert.equal(tier(cache, "necesse"), CACHE_TIER.ordinary);
});

test("a damaged demand file resets instead of stopping the agent", t => {
  const { stateDir, open } = setup(t);
  fs.writeFileSync(path.join(stateDir, "cache-demand.json"), "{");
  assert.equal(tier(open(), "valheim"), CACHE_TIER.ordinary);
});

test("a long-running server counts as recently used when it stops", t => {
  const running = ["necesse"];
  const { cache, clock } = setup(t, running);
  clock.at += 5 * DAY;
  cache.report([]);
  running.length = 0;
  assert.equal(cache.report([item("necesse", 1)]).items[0].lastUsedAt, clock.at);
});

test("a restore that does not fit asks for space and stops waiting when it arrives", async t => {
  const { cache } = setup(t);
  let free = 1024 ** 3, asked = 0;
  await cache.makeRoom(0, { free: () => 0 });
  await cache.makeRoom(5 * 1024 ** 3, { free: () => free, wait: async () => { asked = cache.report([]).needBytes; free = 7 * 1024 ** 3; } });
  assert.equal(asked, 6 * 1024 ** 3);
  assert.equal(cache.report([]).needBytes, 0);
});

test("preloading skips local games, never doubles up and survives a failure", async () => {
  const calls = [];
  const preloader = createPreloader({ isCold: slug => slug !== "local", warm: async slug => { calls.push(slug); if (slug === "broken") throw Error("offline"); } });
  void preloader.add(["broken", "local"]);
  await preloader.add(["broken", "next"]);
  assert.deepEqual(calls, ["broken", "next"]);
  assert.equal(preloader.status().broken.status, "failed");
  assert.equal(preloader.status().next.status, "ready");
});

test("lists only installations that still hold archived files", t => {
  const { stateDir } = setup(t);
  const dirs = Object.fromEntries(["games", "registry", "receipts", "layouts"].map(name => [name, path.join(stateDir, name)]));
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir);
  for (const key of ["unturned", "necesse"]) {
    fs.mkdirSync(path.join(dirs.games, key));
    fs.writeFileSync(path.join(dirs.receipts, key + ".json"), JSON.stringify({ files: [{ path: "a.txt" }, { path: "data.pak" }] }));
  }
  fs.writeFileSync(path.join(dirs.games, "unturned", "data.pak"), "x");
  fs.writeFileSync(path.join(dirs.games, "necesse", ".pb-rogly-depot.json"), JSON.stringify({ files: [{ path: "data.pak", bytes: 40 }] }));
  // A receipt with nothing but small files has nothing to release.
  fs.mkdirSync(path.join(dirs.games, "rust"));
  fs.writeFileSync(path.join(dirs.receipts, "rust.json"), JSON.stringify({ files: [{ path: "readme.txt", bytes: 5 }] }));
  const found = releasableInstallations(dirs.games, dirs);
  assert.deepEqual(found.map(row => row.request), [{ action: "evict-depot-assets", key: "unturned", rollbackId: undefined }]);
  assert.equal(missingSteamAssetBytes(path.join(dirs.games, "necesse")), 40);
  assert.equal(missingSteamAssetBytes(path.join(dirs.games, "unturned")), 0);
});

test("checks a published volume by its cache folder, not by opening it", t => {
  const { stateDir } = setup(t);
  const binaries = ["/usr/local/libexec/playbound-isolated-valheim-data-v1/valheim_server.x86_64"];
  assert.equal(volumeIsCold(binaries, () => true, stateDir), true);
  fs.mkdirSync(path.join(stateDir, "playbound-isolated-valheim-data-v1"));
  assert.equal(volumeIsCold(binaries, () => true, stateDir), false);
  assert.equal(volumeIsCold(binaries, () => false, "/missing"), false);
});
