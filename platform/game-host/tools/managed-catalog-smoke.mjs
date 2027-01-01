// Run as an unprivileged user in a disposable Linux service with PrivateTmp,
// PrivateNetwork, read-only game files, an empty /run and a bounded lifetime.
// This tests the real local registry and game queries. It cannot certify WAN joins.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { catalogTrialsEnabled, managedTrialGames } from "../catalogTrials.js";
import { isLinuxPortBound } from "../portReadiness.js";

const gameSlug = process.argv[2];
const crash = process.argv[3] === "--agent-crash";
const mode = crash ? undefined : process.argv[3];
assert.ok([undefined, "--client", "--remote-client"].includes(mode), "Unknown trial mode");
assert.ok(catalogTrialsEnabled && process.env.PB_PRIVATE_MANAGED_TEST === "1", "Private Linux staging only");
assert.ok(managedTrialGames.includes(gameSlug), "Unreviewed game");
assert.deepEqual(fs.readdirSync("/sys/class/net"), ["lo"]);
for (const file of ["/run/playbound-network/control.sock", "/etc/playbound-network/enabled"]) {
  assert.ok(!fs.existsSync(file), "Do not use the production network helper");
}
const port = 38471;
assert.ok(!isLinuxPortBound(port, "tcp"));
const directory = fileURLToPath(new URL("../", import.meta.url));
const gamesDir = fs.realpathSync(process.env.GAME_HOST_GAMES_DIR);
const root = fs.mkdtempSync("/tmp/pb-managed-");
const secret = randomBytes(32).toString("hex");
const url = "http://127.0.0.1:" + port;
// Never inherit service credentials, storage paths or public interfaces.
const env = {
  PATH: "/usr/local/bin:/usr/bin:/bin:/usr/games", LANG: "C.UTF-8", HOME: root,
  GAME_HOST_BIND_ADDRESS: "127.0.0.1", GAME_HOST_PUBLIC_IP: "127.0.0.1",
  GAME_HOST_PORT: String(port), GAME_HOST_SECRET: secret,
  GAME_HOST_GAMES_DIR: gamesDir, PLAYBOUND_CATALOG_STAGING: "1", PB_MANAGED_TRIAL: gameSlug,
  GAME_HOST_STATE_DIR: root + "/state", GAME_HOST_MANAGED_LOG_DIR: root + "/logs",
  MIRROR_ARCHIVE_DIR: root + "/archives", PLAYBOUND_SITE_URL: url,
};
let agent;
const capacities = gameSlug === "nazi-zombies-portable" ? [4, 2, 3] : [10, 6, 4];
// Exercise different bot populations in the same two simultaneous rooms.
// A stale or cross-room query must fail even with zero humans connected.
const botTargets = ["soldat", "cs2d"].includes(gameSlug) ? [2, 1, 0] : null;
const rooms = capacities.map((maxPlayers, i) => ({
  gameSlug, editionSlug: "official", communityServerId: randomBytes(12).toString("hex"),
  name: "Private preflight " + maxPlayers, settings: { maxPlayers, ...(botTargets && { botTarget: botTargets[i] }) },
}));
async function api(route, method = "GET", body) {
  const res = await fetch(url + route, {
    method, headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000), redirect: "error",
  });
  if (!res.ok) throw Error(method + " " + route + " HTTP " + res.status);
  return res.json();
}
async function start() {
  agent = spawn(process.execPath, ["index.js"], { cwd: directory, env, stdio: "ignore" });
  await once(agent, "spawn");
  for (let i = 0; i < 60; i++) {
    if (agent.exitCode !== null || agent.signalCode) throw Error("Test agent exited");
    try { await api("/managed"); return; } catch { await wait(150); }
  }
  throw Error("Test agent not ready");
}
async function stop(abrupt = false) {
  if (abrupt) assert.ok(agent?.exitCode === null && !agent.signalCode, "Agent already exited");
  if (agent?.exitCode === null && !agent.signalCode) {
    const closed = once(agent, "exit");
    // Only our private child. Leave both game processes and their state intact.
    assert.ok(agent.kill(abrupt ? "SIGKILL" : "SIGTERM"));
    const [, signal] = await closed;
    if (abrupt) assert.equal(signal, "SIGKILL");
  }
}
async function verify(room, expected, players = 0) {
  const id = room.communityServerId;
  const end = Date.now() + 70000;
  while (Date.now() < end) {
    const { jobs, rooms } = await api("/managed");
    if (jobs[id]?.status === "failed") throw Error("Provisioning failed for " + room.settings.maxPlayers + " slots");
    const r = rooms.find(x => x.communityServerId === id);
    if (r && jobs[id]?.status === "running") {
      const result = await api("/managed/" + id + "/players");
      if (result.maxPlayers === room.settings.maxPlayers && result.players === players &&
          (!botTargets || result.bots === room.settings.botTarget)) {
        assert.ok(r.pid > 0 && r.roomId);
        assert.equal(r.gameSlug, gameSlug);
        assert.equal(r.settings.maxPlayers, room.settings.maxPlayers);
        if (expected) {
          for (const key of ["pid", "roomId", "port", "processStartedAt"]) assert.equal(r[key], expected[key], key);
        }
        const home = path.join(root, gameSlug, id);
        assert.equal(fs.realpathSync(home), home);
        assert.ok(fs.readFileSync("/proc/" + r.pid + "/environ", "utf8").split("\0").includes("HOME=" + home));
        return r;
      }
    }
    await wait(250);
  }
  throw Error("Capacity check timed out for " + room.settings.maxPlayers + " slots");
}
async function remove(room, runtime) {
  const id = room.communityServerId;
  await api("/managed/" + id, "DELETE");
  const status = await api("/managed");
  assert.equal(status.jobs[id].status, "stopped");
  assert.ok(!status.rooms.some(r => r.communityServerId === id));
  for (const proto of ["tcp", "udp"]) assert.ok(!isLinuxPortBound(runtime.port, proto));
}

try {
  await start();
  assert.equal((await api("/managed")).rooms.length, 0);
  const pair = rooms.slice(0, 2);
  for (const room of pair) await api("/managed", "POST", room);
  const before = await Promise.all(pair.map(room => verify(room)));
  assert.notEqual(before[0].pid, before[1].pid);
  assert.notEqual(before[0].port, before[1].port);
  const markers = pair.map(room => path.join(root, gameSlug, room.communityServerId, ".trial-id"));
  if (crash) {
    for (const [i, marker] of markers.entries()) {
      assert.equal(fs.realpathSync(path.dirname(marker)), path.dirname(marker));
      fs.writeFileSync(marker, pair[i].communityServerId, { flag: "wx", mode: 0o600 });
    }
  }
  await stop(crash);
  await start();
  await Promise.all(pair.map((room, i) => verify(room, before[i])));
  if (crash) {
    for (const [i, marker] of markers.entries()) {
      assert.equal(fs.readFileSync(marker, "utf8"), pair[i].communityServerId);
    }
  }
  let sibling = 0, replacement, receipt;
  async function replaceSibling(players) {
    await remove(rooms[0], before[0]);
    await verify(rooms[1], before[1], players);
    await api("/managed", "POST", rooms[2]);
    replacement = await verify(rooms[2]);
    assert.equal(replacement.port, before[0].port);
    assert.notEqual(replacement.pid, before[0].pid);
    await verify(rooms[1], before[1], players);
    sibling = 2;
  }
  if (mode) {
    const verifyClient = mode === "--client"
      ? (await import("./catalog-client-smoke.mjs")).verifyClient
      : (await import("./catalog-remote-client.mjs")).verifyRemote;
    const read = i => api("/managed/" + rooms[i].communityServerId + "/players");
    receipt = await verifyClient(gameSlug, {
      pid: before[1].pid,
      port: before[1].port,
      maxPlayers: capacities[1],
      async whileOccupied() {
        await stop();
        await start();
        await Promise.all([verify(pair[0], before[0]), verify(pair[1], before[1], 1)]);
        await replaceSibling(1);
      },
      async read() {
        const [other, target] = await Promise.all([read(sibling), read(1)]);
        assert.equal(other.players, 0, "Unexpected player in sibling room");
        assert.equal(other.maxPlayers, capacities[sibling]);
        if (botTargets) {
          assert.equal(other.bots, botTargets[sibling]);
          assert.equal(target.bots, botTargets[1]);
        }
        return target;
      },
    });
    await verify(rooms[2], replacement);
  } else {
    await replaceSibling(0);
  }
  await verify(rooms[1], before[1]);
  await remove(rooms[2], replacement);
  await remove(rooms[1], before[1]);
  assert.equal((await api("/managed")).rooms.length, 0);
  if (crash) console.log(gameSlug, "passed abrupt agent restart and separate profile checks");
  const report = mode === "--remote-client" ? console.error : console.log;
  if (receipt) report(JSON.stringify({ gameSlug, privateManagedClient: true, occupiedRecovery: true, ...receipt }));
  report(gameSlug, "passed separate", capacities.slice(0,2).join("/"), "rooms, recovery,", capacities[2], "slot port reuse and shutdown");
} finally {
  // The enclosing transient service reaps any orphan on error and removes its private /tmp.
  for (const room of rooms) await api("/managed/" + room.communityServerId, "DELETE").catch(() => {});
  await stop();
}
