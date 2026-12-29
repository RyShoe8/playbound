// Operator-only preflight. Run as an unprivileged user inside a disposable
// private network and mount namespace with a read-only game installation.
// No customer IDs, paid orders, live leases or production health receipts.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { catalogTrials, catalogTrialsEnabled, isolatedNetwork } from "../catalogTrials.js";
import { mwllRecipe } from "../mwllRuntime.js";
import { queryRoomOccupancy } from "../playerQueries.js";
import { createPortReservations, isLinuxPortBound } from "../portReadiness.js";

const gameSlug = process.argv[2];
assert.ok(catalogTrialsEnabled && isolatedNetwork(), "Private Linux staging only");
assert.ok(["mechwarrior-living-legends", "srb2", "dr-robotniks-ring-racers"].includes(gameSlug));
const root = fs.realpathSync(process.env.GAME_HOST_GAMES_DIR);
const home = fs.mkdtempSync(path.join(os.tmpdir(), "paired-rooms-"));
const mwll = gameSlug === "mechwarrior-living-legends";
const recipe = mwll ? mwllRecipe({root,home}) : catalogTrials(root, {pair:gameSlug})[gameSlug];
const reservations = createPortReservations((p, protocol) => !isLinuxPortBound(p, protocol));
const rooms = new Map();
const log = data => console.log(JSON.stringify({gameSlug,...data}));
const cgroup = fs.readFileSync("/proc/self/cgroup","utf8").match(/^0::(\/[^\n]+)/m)?.[1];
function memory() {
  if (!cgroup || !cgroup.endsWith(".service")) return {};
  const read = name => {
    const file = path.join("/sys/fs/cgroup", cgroup, "memory." + name);
    return fs.existsSync(file) ? Number(fs.readFileSync(file,"utf8")) : undefined;
  };
  return {groupBytes:read("current"),peakGroupBytes:read("peak")};
}

async function check(room) {
  assert.equal(room.child.exitCode, null);
  const count = await queryRoomOccupancy(room);
  assert.equal(count?.players, 0);
  assert.equal(count?.maxPlayers, room.settings.maxPlayers);
  return count.maxPlayers;
}

async function start(maxPlayers) {
  const started = Date.now();
  const port = await reservations.allocate(recipe,gameSlug);
  assert.ok(port, "No available port");
  const ctx = { gameSlug, port, name:"Test " + port, testSpawn:true, settings:{maxPlayers} };
  const dir = path.join(home, String(port));
  fs.mkdirSync(dir, {recursive:true, mode:0o700});
  await recipe.prepareSpawn?.(port,ctx);
  const args = recipe.args(port,ctx);
  const binary = recipe.resolveBinary?.(recipe.binaries) ?? recipe.binaries[0];
  const child = spawn(binary,args,{
    cwd:recipe.cwd(port,ctx), env:{ PATH:"/usr/bin:/bin", ...recipe.spawnEnv?.(port,ctx), HOME:dir },
    detached:true, stdio:["pipe","pipe","pipe"],
  });
  child.stdin.on("error",()=>{});
  child.stdout.resume();
  // Keep diagnostics inside the isolated operator session.
  let diagnostics = "";
  child.stderr.on("data",data => { diagnostics = (diagnostics + data).slice(-700); });
  await once(child,"spawn");
  const room = {...ctx,child};
  rooms.set(port,room);
  assert.ok(await recipe.waitReady(room,child,recipe.startupReadyTimeoutMs,queryRoomOccupancy),
    "Startup failed on port " + port + " exit=" + child.exitCode + " signal=" + child.signalCode + diagnostics);
  log({port, slots:await check(room), startMs:Date.now()-started, ...memory()});
  return room;
}

async function stop(room) {
  const {port,child} = room;
  if (child.exitCode === null && !child.signalCode) {
    const stopped = once(child,"exit");
    if (recipe.shutdownCommand) child.stdin.write(recipe.shutdownCommand);
    else signalGroup(child,recipe.shutdownSignal || "SIGTERM");
    const timer = setTimeout(()=>signalGroup(child,"SIGKILL"),recipe.shutdownSignalGraceMs || 5000);
    try { await stopped; } finally { clearTimeout(timer); }
  }
  for(let p=port; p<port+recipe.portSpan; p++) {
    for(let i=0; i<30 && isLinuxPortBound(p,recipe.protocol); i++) await sleep(100);
    assert.ok(!isLinuxPortBound(p,recipe.protocol),"Port still occupied " + p);
  }
  rooms.delete(port);
  reservations.release(gameSlug,port);
  log({port, released:true, signal:child.signalCode, exit:child.exitCode});
  assert.notEqual(child.signalCode,"SIGKILL");
  assert.ok(child.exitCode === 0 || child.signalCode === (recipe.shutdownSignal || "SIGTERM"), "Unexpected exit");
}

// Like the host, signal only the detached process group this check owns.
function signalGroup(child,signal) {
  if (child.exitCode !== null || child.signalCode) return;
  try { process.kill(-child.pid,signal); }
  catch (error) { if (error.code !== "ESRCH") throw error; }
}

try {
  const first = await start(4);
  const second = await start(8);
  assert.notEqual(first.port,second.port);
  await sleep(3000);
  log({simultaneous:await Promise.all([check(first),check(second)]),...memory()});
  await stop(first);
  await check(second);
  const third = await start(6);
  assert.equal(third.port,first.port);
  log({reused:third.port, simultaneous:await Promise.all([check(third),check(second)])});
  await stop(second);
  await stop(third);
} finally {
  const results = await Promise.allSettled(Array.from(rooms.values(), stop));
  for (const result of results) if (result.status === "rejected") console.error(result.reason);
  fs.rmSync(home,{recursive:true,force:true});
}
log({complete:true,...memory()});
