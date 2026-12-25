import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { pendingReleaseChecks, createDailyInstallationUpdates, latestInstallationBuild, steamPublicBuild, automaticInstallationUpdate } from "./dailyInstallationUpdates.js";
import { createInstallationCoordinator, createInstallationStore } from "./installationJobs.js";
import { REVIEWED_JAVA } from "./reviewedJavaUpdates.js";
import { OPEN_FORTRESS_RELEASE } from "./openFortressUpdates.js";
import { PAIRED_RUNTIMES } from "./pairedRuntimeUpdates.js";

test("Pending feeds compare asset hashes, isolate failures and detect a newly populated depot", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-pending-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const request = async url => {
    if (url.endsWith("tsserver.json")) return Response.json({ game: {
      patch_path: "TSServer18847", instructions_hash: "8cf4eb01ddc7632ead0097d0aceb400855bbedc4bed814dbce933e6a70e0fcfb",
    }});
    if (url.includes("totemarts")) return Response.json({ game: {
      patch_path: "Patch18038", instructions_hash: "876df509541f9c90fc5e86083350545f35967d140ed378b0ecfb23efbc0cb778",
    }});
    if (url.includes("Erupe")) throw Error("upstream unavailable");
    if (url.includes("mechlivinglegends")) return new Response("/Bin64/new.dll:AA:1\n");
    return Response.json({tag_name:"latest", assets:[{name:"OpenJK-linux-x86_64.tar.gz",digest:"sha256:" + "a".repeat(64)}]});
  };
  for (const [size, status] of [["0","empty_depot"],["200","review_required"],["invalid","check_failed"]]) {
    const run = async () => String.raw`"1180760" { "path" "C:\Steam\Server" "depots" {
      "1180761" { "manifests" { "public" { "size" "${size}" } } }
      "branches" { "public" { "buildid" "1234" } } } }`;
    const rows = await pendingReleaseChecks(dir, {run, request});
    assert.deepEqual(Object.fromEntries(rows.map(row => [row.key, row.status])), {
      "renegade-x": "unchanged", firestorm: "unchanged", "monster-hunter-frontier": "check_failed",
      "star-wars-jedi-knight-jedi-academy": "review_required", "risk-of-rain-2": status,
      "mechwarrior-living-legends": "review_required",
    });
  }
});

test("Open Fortress discovery follows previous2021 and mod metadata, never TF2 public", async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-of-metadata-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const run = async (_command, args) => {
    assert.ok(args.includes("244310")); assert.ok(!args.includes("232250"));
    return '"244310" { "depots" { "branches" { "public" { "buildid" "999" } "previous2021" { "buildid" "6982827" } } } }';
  };
  const request = async () => new Response(null, { headers: { etag: OPEN_FORTRESS_RELEASE.etag, "content-length": String(OPEN_FORTRESS_RELEASE.archiveBytes) } });
  assert.equal(await latestInstallationBuild("open-fortress", { run, request, steamHome: home }), PAIRED_RUNTIMES["open-fortress"].latest);
  assert.match(await latestInstallationBuild("open-fortress", { run, steamHome: home, request: async () => new Response(null, { headers: { etag: '"abcd-1234"', "content-length": "1234" } }) }), /^sdk-6982827-mod-abcd-1234-1234$/);
});

test("Trackmania daily discovery uses HEAD, never downloads its large package", async () => {
  const build=await latestInstallationBuild("trackmania",{request:async (url,input)=>{assert.equal(input.method,"HEAD");assert.equal(url,"https://nadeo-download.cdn.ubi.com/trackmania/TrackmaniaServer_Latest.zip");return new Response(null,{headers:{etag:'"017668822791cdcd01639bb436b6edee-31"'}});}});
  assert.equal(build,"etag-017668822791cdcd01639bb436b6edee-31");
});

test("source discovery retains Hurry Curry's newer branch and Freeciv's stable channel",async()=>{
  assert.equal(await latestInstallationBuild("hurry-curry",{request:async()=>new Response(JSON.stringify([{sha:"b".repeat(40)}]))}),"commit-"+"b".repeat(40));
  assert.equal(await latestInstallationBuild("freeciv",{request:async()=>new Response('<a href="freeciv-3.2.5.tar.xz">stable</a><a href="freeciv-3.2.11.tar.xz">stable</a><a href="freeciv-4.0.0-beta.tar.xz">beta</a>')}),"3.2.11");
});

test("SS14 chooses official Linux build by timestamp and rejects untrusted packages",async()=>{
  const build=(id,time,url)=>({time,server:{'linux-x64':{url:url||`https://wizards.cdn.spacestation14.com/fork/wizards/version/${id}/file/SS14.Server_linux-x64.zip`,sha256:'a'.repeat(64),size:100}}});
  const older='b'.repeat(40),newer='a'.repeat(40),invalid='c'.repeat(40);
  const request=async()=>Response.json({builds:{[older]:build(older,'2026-09-01T00:00:00Z'),[newer]:build(newer,'2026-10-01T00:00:00Z'),[invalid]:build(invalid,'2026-11-01T00:00:00Z','https://untrusted.test/server.zip')}});
  assert.equal(await latestInstallationBuild('space-station-14',{request}),newer);
  await assert.rejects(latestInstallationBuild('space-station-14',{request:async()=>Response.json({builds:{[invalid]:build(invalid,'2026-11-01T00:00:00Z','https://untrusted.test/server.zip')}})}),/unavailable/);
});

test("Java discovery uses the dedicated asset and tracks a mutable tag by digest", async () => {
  for (const key of ["ysoccer", "triplea"]) {
    const profile = REVIEWED_JAVA[key], tag = key === "ysoccer" ? "ysoccer-online-latest" : profile.latest;
    const asset = key === "ysoccer" ? "ysoccer-server.jar" : "game-headless.zip";
    const request = async url => {
      assert.ok(url.endsWith(key === "ysoccer" ? "/releases/tags/ysoccer-online-latest" : "/releases/latest"));
      return new Response(JSON.stringify({ tag_name: tag, draft: false, prerelease: false, assets: [{ name: asset, size: 100, digest: `sha256:${"a".repeat(64)}`, browser_download_url: `https://github.com/${profile.repository}/releases/download/${tag}/${asset}` }] }));
    };
    assert.equal(await latestInstallationBuild(key, { request }), key === "ysoccer" ? `sha256-${"a".repeat(64)}` : tag);
  }
});

function fixture(t, prepare) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-daily-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const gamesRoot = path.join(root, "games"), stateDir = path.join(root, "state");
  const current = path.join(gamesRoot, "team-fortress-2");
  fs.mkdirSync(path.join(current, "steamapps"), { recursive: true });
  const manifest = path.join(current, "steamapps/appmanifest_232250.acf");
  const install = (build = "100", branch = "") => fs.writeFileSync(manifest, `"appid" "232250" "StateFlags" "4" "buildid" "${build}" ${branch ? `"BetaKey" "${branch}"` : ""}`);
  install(); fs.writeFileSync(path.join(current, "srcds_linux64"), "fixture", { mode: 0o755 });
  const running = [], launches = [];
  const coordinator = createInstallationCoordinator({ prepare, stateDir, gamesRoot, rooms: () => running, scan: async () => 0, launch: async (job) => launches.push(job) });
  let clock = 1_000_000, calls = 0, version = "200", fail = false;
  const latest = async () => { calls++; if (fail) throw new Error("private error never exposed"); return version; };
  const daily = () => createDailyInstallationUpdates({ stateDir, coordinator, latest, now: () => clock });
  const store = createInstallationStore(stateDir);
  return { stateDir, coordinator, running, launches, store, install, daily,
    advance: () => { clock += 24 * 60 * 60_000; }, calls: () => calls,
    version: (value) => { version = value; }, fail: (value) => { fail = value; } };
}

test("Steam public build ignores beta/depot build IDs and fails closed on missing/duplicate metadata", () => {
  const info = 'Steam log "232250" { "depots" { "123" { "buildid" "999" } "branches" { "preview" { "buildid" "888" } "public" { "buildid" "200" } } } }';
  assert.equal(steamPublicBuild(info, 232250), "200");
  assert.equal(steamPublicBuild(info, 232250, "preview"), "888");
  assert.throws(() => steamPublicBuild(info, 730));
  assert.throws(() => steamPublicBuild(info.replace('"public"', '"private"'), 232250));
  assert.throws(() => steamPublicBuild(info.replace('"buildid" "200"', '"buildid" "200" "buildid" "300"'), 232250));
});

test("daily release check queues once across repeated polls, concurrent calls and restart; never stops running games", async (t) => {
  const f = fixture(t); f.running.push({ gameSlug: "tf2" });
  const updater = f.daily();
  await Promise.all([updater.tick(), updater.tick()]);
  await f.daily().tick();
  assert.equal(f.calls(), 1); assert.equal(f.store.all().length, 1);
  await f.coordinator.tick(); assert.equal(f.launches.length, 0);
  f.advance(); await f.daily().tick(); assert.equal(f.store.all().length, 1);
  assert.equal(f.daily().snapshot().targets["team-fortress-2"].status, "queued");
});

test("unchanged or older releases create no jobs and pinned handlers are explicitly review required", async (t) => {
  const f = fixture(t); f.version("100"); await f.daily().tick();
  assert.equal(f.store.all().length, 0);
  assert.equal(f.daily().snapshot().targets.xonotic.status, "review_required");
  f.advance(); f.version("99"); await f.daily().tick(); assert.equal(f.store.all().length, 0);
});

test("failed discovery retries next day without exposing errors or changing installations", async (t) => {
  const f = fixture(t); f.fail(true); await f.daily().tick();
  assert.equal(f.store.all().length, 0);
  const row = f.daily().snapshot().targets["team-fortress-2"];
  assert.equal(row.status, "check_failed"); assert.doesNotMatch(row.message, /private/);
  f.advance(); f.fail(false); await f.daily().tick(); assert.equal(f.store.all().length, 1);
});

test("cancelled or failed build is not requeued daily; a genuinely new build is eligible", async (t) => {
  const f = fixture(t); await f.daily().tick();
  f.coordinator.cancel(f.store.all()[0].id);
  f.advance(); await f.daily().tick(); assert.equal(f.store.all().length, 1);
  assert.equal(f.daily().snapshot().targets["team-fortress-2"].status, "review_required");
  f.advance(); f.version("300"); await f.daily().tick(); assert.equal(f.store.all().length, 2);
});

test("completed update followed by rollback is not silently undone by the next daily check", async (t) => {
  const f = fixture(t); await f.daily().tick();
  f.store.write({ ...f.store.all()[0], status: "completed" }); f.install("200");
  f.advance(); await f.daily().tick();
  f.install("100"); f.advance(); await f.daily().tick();
  assert.equal(f.store.all().length, 1);
  assert.equal(f.daily().snapshot().targets["team-fortress-2"].status, "review_required");
});

test("a manual rollback before the first daily check is respected too", async t => {
  const f = fixture(t), id = randomUUID();
  f.store.write({ id, key: "team-fortress-2", action: "rollback", status: "completed", beforeBuild: "200", afterBuild: "100", createdAt: 1 });
  await f.daily().tick();
  assert.equal(f.store.all().length, 1);
  assert.equal(f.daily().snapshot().targets["team-fortress-2"].status, "review_required");
  f.advance(); f.version("300"); await f.daily().tick();
  assert.equal(f.store.all().length, 2);
});

test("Windows report replacement retries a transient scanner lock without losing the schedule", { skip: process.platform !== "win32" }, async t => {
  const f = fixture(t), rename = fs.promises.rename.bind(fs.promises); let blocked = false;
  t.mock.method(fs.promises, "rename", async (...args) => {
    if (!blocked) { blocked = true; throw Object.assign(new Error("temporary scanner lock"), { code: "EPERM" }); }
    return rename(...args);
  });
  await f.daily().tick();
  assert.equal(blocked, true); assert.equal(f.store.all().length, 1);
  assert.equal(f.daily().snapshot().targets["team-fortress-2"].status, "queued");
});

test("non-public installed Steam branches are not switched automatically", async (t) => {
  const f = fixture(t); f.install("100", "preview"); await f.daily().tick();
  assert.equal(f.calls(), 0); assert.equal(f.store.all().length, 0);
});

test("maintenance worker and metadata probes never launch concurrently", async (t) => {
  const f = fixture(t); f.coordinator.queue("team-fortress-2", "update", "admin");
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const checking = f.coordinator.withMetadataCheck(() => gate);
  await f.coordinator.tick(); assert.equal(f.launches.length, 0);
  release(); await checking; await f.coordinator.tick(); assert.equal(f.launches.length, 1);
});

test("Steam discovery uses its own home and read-only app metadata commands", async (t) => {
  const f = fixture(t);
  const build = await latestInstallationBuild("team-fortress-2", { steamHome: path.join(f.stateDir, "metadata-home"), run: async (command, args) => {
    assert.equal(command, "/usr/bin/env"); assert.equal(args[0], "-i"); assert.ok(args.some((arg) => arg.startsWith("HOME=")));
    assert.ok(args.includes("+app_info_update")); assert.ok(!args.includes("+app_update"));
    return '"232250" { "depots" { "branches" { "public" { "buildid" "200" } } } }';
  } });
  assert.equal(build, "200");
});

test("a stale interrupted daily check catches up after restart instead of waiting another day", async (t) => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.stateDir, "daily-installation-updates.json"), JSON.stringify({ version: 1, enabled: true, startedAt: 1, nextCheckAt: 100_000_000, targets: {} }));
  f.advance(); await f.daily().tick();
  assert.equal(f.calls(), 1); assert.equal(f.store.all().length, 1);
});

test("official GitHub discovery rejects prereleases before they can be queued", async () => {
  await assert.rejects(latestInstallationBuild("mindustry", { request: async () => new Response(JSON.stringify({ draft: false, prerelease: true, tag_name: "v999" })) }), /stable/);
  assert.equal(await latestInstallationBuild("mindustry", { request: async () => new Response(JSON.stringify({ draft: false, prerelease: false, tag_name: "v160.7" })) }), "160.7");
});

test("ET Legacy discovers the stable publisher version and refuses malformed metadata", async () => {
  assert.equal(await latestInstallationBuild("wolfenstein-enemy-territory", { request: async () => new Response("<h2>ET: Legacy stable release 2.86.2 - Taking Fire!!!</h2>") }), "2.86.2");
  await assert.rejects(latestInstallationBuild("wolfenstein-enemy-territory", { request: async () => new Response("<html>upstream unavailable</html>") }), /metadata is unavailable/);
});

test("TES3MP and RVGL discover official versions without confusing game and engine versions", async () => {
  assert.equal(await latestInstallationBuild("morrowind", { request: async (url) => {
    assert.ok(url.endsWith("/releases?per_page=30"));
    return new Response(JSON.stringify([
      { draft: false, prerelease: false, tag_name: "tes3mp-9.0.0-vr" },
      { draft: false, prerelease: true, tag_name: "tes3mp-10.0.0" },
      { draft: false, prerelease: false, tag_name: "tes3mp-0.7.0" },
      { draft: false, prerelease: false, tag_name: "tes3mp-0.8.1" },
    ]));
  } }), "0.8.1");
  await assert.rejects(latestInstallationBuild("morrowind", { request: async () => new Response(JSON.stringify([{ draft: false, prerelease: false, tag_name: "tes3mp-0.8.1-vr" }])) }), /standard release is unavailable/);
  assert.equal(await latestInstallationBuild("re-volt-rvgl", { request: async () => new Response('<div>Current version: <b>23.1030a1</b></div>') }), "23.1030a1");
  await assert.rejects(latestInstallationBuild("re-volt-rvgl", { request: async () => new Response("No stable version available") }), /metadata is unavailable/);
});

test("Zandronum discovery reads the dedicated amd64 package and rejects ambiguity", async () => {
  const entry='Package: zandronum-server\nVersion: 3.2.1-1\nArchitecture: amd64\n';
  assert.equal(automaticInstallationUpdate('freedoom'),true);
  assert.equal(await latestInstallationBuild('freedoom',{request:async()=>new Response(entry)}),'3.2.1-1');
  for(const body of [entry+'\n'+entry,entry.replace('amd64','arm64'),'<html>challenge</html>'])
    await assert.rejects(latestInstallationBuild('freedoom',{request:async()=>new Response(body)}),/missing or ambiguous/);
});

test("Zandronum queues the reviewed package revision once and never installs an unknown revision", async t => {
  const f=fixture(t),jobs=[];let available='3.2.1-1',clock=100000;
  const coordinator={withMetadataCheck:fn=>fn(),snapshot:()=>({targets:[{key:'freedoom',installed:true,buildId:'3.2.1'}],jobs}),queue:()=>{const job={id:'zandro-one',status:'completed'};jobs.push(job);return job;}};
  const daily=()=>createDailyInstallationUpdates({stateDir:f.stateDir,coordinator,latest:async()=>available,now:()=>clock});
  await daily().tick();assert.equal(jobs.length,1);assert.equal(daily().snapshot().targets.freedoom.status,'queued');
  clock+=86400000;await daily().tick();assert.equal(jobs.length,1);assert.equal(daily().snapshot().targets.freedoom.status,'review_required');
  available='3.2.1-2';clock+=86400000;await daily().tick();assert.equal(jobs.length,1);assert.equal(daily().snapshot().targets.freedoom.status,'review_required');
});

test("new pinned component releases require review, while unchanged lettered RVGL versions do not queue", async (t) => {
  const f = fixture(t); let current = "23.1030a1";
  const coordinator = { snapshot: () => ({ targets: [{ key: "re-volt-rvgl", installed: true, buildId: "23.1030a1" }] }), withMetadataCheck: (fn) => fn(), queue: () => { throw new Error("must not queue"); } };
  const daily = () => createDailyInstallationUpdates({ stateDir: f.stateDir, coordinator, latest: async () => current, now: () => Date.now() });
  await daily().tick(); assert.equal(daily().snapshot().targets["re-volt-rvgl"].status, "up_to_date");
  fs.unlinkSync(path.join(f.stateDir,"daily-installation-updates.json")); current = "24.0101a1";
  await daily().tick(); assert.equal(daily().snapshot().targets["re-volt-rvgl"].status, "review_required");
});

test("paired releases discover server builds on their declared channels",async()=>{
  assert.equal(await latestInstallationBuild("bombsquad",{request:async()=>new Response('https://files.ballistica.net/bombsquad/builds/BombSquad_Server_Linux_x86_64_1.8.2.tar.gz')}),"1.8.2");
  const newest="weekly-linux-x86_64-2026-10-14T20_51.zip";
  assert.equal(await latestInstallationBuild("veloren",{request:async()=>new Response(JSON.stringify({draft:false,tag_name:"weekly",assets:[{name:newest},{name:"weekly-linux-x86_64-2024-01-01T01_00.zip"},{name:"nightly-linux-x86_64-2027-01-01T01_00.zip"}]}))}),newest);
});
test("paired release checks queue the reviewed upgrade, flag future packages, and retain rollback suppression",async t=>{
  const f=fixture(t);let available="1.8.2";const jobs=[];
  const coordinator={withMetadataCheck:fn=>fn(),snapshot:()=>({targets:[{key:"bombsquad",installed:true,buildId:"1.8.0a101"}],jobs}),queue:()=>{const job={id:"one",status:"completed"};jobs.push(job);return job;}};
  let clock=100000;const daily=()=>createDailyInstallationUpdates({stateDir:f.stateDir,coordinator,latest:async()=>available,now:()=>clock});
  await daily().tick();assert.equal(jobs.length,1);clock+=86400000;await daily().tick();assert.equal(jobs.length,1);assert.equal(daily().snapshot().targets.bombsquad.status,"review_required");
  available="1.8.3";clock+=86400000;await daily().tick();assert.equal(jobs.length,1);assert.match(daily().snapshot().targets.bombsquad.message,/paired package/);
});


test("every installation without daily discovery has an explicit manual limitation", async () => {
  const { createRequire } = await import("node:module");
  const manual = createRequire(import.meta.url)("./manualInstallationUpdates.json");
  const { INSTALLATION_TARGETS } = await import("./installationTargets.js");
  const missing = Object.keys(INSTALLATION_TARGETS).filter(key => !automaticInstallationUpdate(key));
  assert.deepEqual(Object.keys(manual).sort(), missing.sort());
  for (const reason of Object.values(manual)) assert.match(reason, /^Manual: .{60,}/);
});

test("restore cached server files before the credential-free worker launches", async t => {
  const order = [];
  const f = fixture(t, async (_, job) => { order.push(job.key); assert.equal(f.launches.length, 0); });
  f.coordinator.queue("team-fortress-2", "update", "test");
  await f.coordinator.tick();
  assert.deepEqual(order, ["team-fortress-2"]);
  assert.equal(f.launches.length, 1);
});
test("archive failure is actionable and cannot leak a signed URL or start an update", async t => {
  const f = fixture(t, async () => { throw Error("private url"); });
  const job = f.coordinator.queue("team-fortress-2", "update", "test");
  await f.coordinator.tick();
  assert.equal(f.launches.length, 0);
  assert.equal(f.store.read(job.id).status, "failed");
  assert.match(f.store.read(job.id).message, /restore failed/);
  assert.doesNotMatch(f.store.read(job.id).message, /private url/);
});
test("cancelling during restore never launches the worker", async t => {
  const f = fixture(t, async (_, job) => f.coordinator.cancel(job.id));
  const job = f.coordinator.queue("team-fortress-2", "update", "test");
  await f.coordinator.tick();
  assert.equal(f.launches.length, 0);
  assert.equal(f.store.read(job.id).status, "cancelled");
});

test("Archived servers are compared with Steam without restoring or queueing them", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-archived-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const key = "counter-strike-2";
  const coordinator = {
    withMetadataCheck: work => work(),
    snapshot: () => ({ targets: [{ key, installed: false, archivedBuild: "10" }], jobs: [] }),
    enqueue: () => assert.fail("An archived server must not be queued"),
  };
  for (const [available, status] of [["10", "up_to_date"], ["11", "review_required"]]) {
    const stateDir = path.join(dir, available);
    fs.mkdirSync(stateDir);
    const daily = createDailyInstallationUpdates({ stateDir, coordinator, latest: async () => available });
    await daily.tick();
    assert.equal(daily.snapshot().targets[key].status, status);
    assert.equal(daily.snapshot().targets[key].availableBuild, available);
  }
});
