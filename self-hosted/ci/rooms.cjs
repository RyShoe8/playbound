"use strict";
// Disposable hosted runners only. Exercise the installed agent as its owner.
// Never export state, player names, logs or machine credentials in CI.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const { setTimeout: delay } = require("node:timers/promises");
const games = {
  ...require("../../launcher/services/selfHosted/games.json"),
  ...Object.fromEntries(Object.entries(require("../../launcher/services/selfHosted/forgeGames.json"))
    .filter(([,spec]) => spec.ubuntuBundle || spec.windows)),
};

function profiles(system) {
  if (!["win32", "linux"].includes(system)) throw Error("Unknown host system");
  return Object.entries(games)
    // A hosted runner has no owner to supply a game's server key.
    .filter(([, spec]) => system === "linux" ? (!spec.managed || spec.ubuntuBundle) && !spec.steam?.key : spec.windows)
    .map(([game, spec]) => ({
      ...spec, game, system, maps: system==="win32" ? spec.windowsMaps ?? spec.maps : spec.maps, lobby: system==="win32" && spec.managed ? false : spec.lobby,
      // Local Windows Forge reserves the tenth OpenArena port.
      port: system === "win32" && game === "openarena" ? 27969 : spec.port,
    }));
}

function windowsTransport() {
  const owner = execFileSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], {encoding:"utf8"})
    .match(/S-1-5-[0-9-]+/)?.[0];
  if (!owner) throw Error("Missing local owner");
  const pipe = "\\\\.\\pipe\\PlayBound.NativePilot." + owner;
  return request => new Promise((resolve, reject) => {
    const socket = net.connect(pipe, () => socket.write(JSON.stringify(request) + "\n"));
    socket.setTimeout(35000, () => socket.destroy(Error("Service timeout")));
    socket.on("error", reject);
    let data = "";
    socket.on("data", chunk => {
      data += chunk;
      if (data.length > 65536) socket.destroy(Error("Oversize service reply"));
      else if (data.endsWith("\n")) socket.end();
    });
    socket.on("end", () => {
      try { resolve(JSON.parse(data)); } catch (error) { reject(error); }
    });
  });
}

function ubuntuTransport(request) {
  return JSON.parse(execFileSync("sudo", ["-n", "-u", "pbhost", "/usr/local/bin/playbound-agent"], {
    input: JSON.stringify(request) + "\n", timeout: 90000, encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  }));
}

class UnsafeHost extends Error {}

async function exercise(profile, send, wait = delay) {
  const { game, system, port, maps, lobby, world } = profile;
  // Its owner creates the world from the game, so a clean run has nothing to back up.
  const ownerWorld = Boolean(profile.steam?.adminPassword);
  const target = system === "win32" ? { game } : { port };
  let step;
  function check(ok, issue) {
    if (!ok) throw Error(step + ": " + issue);
  }
  async function call(action, options = {}) {
    step = action;
    let response;
    try { response = await send({ ...target, action, ...options }); }
    catch { throw Error(action + ": service communication failed"); }
    check(!response?.error && Array.isArray(response?.rooms), "agent rejected command");
    if (system === "win32") {
      check(response.native && response.port === port && response.rooms.length === 1, "wrong endpoint");
      if (game === "openarena") check(response.forge && response.service && !response.paired, "expected unpaired Forge");
    }
    const room = response.rooms.find(row => row.port === port);
    check(response.rooms.length === (room ? 1 : 0), "unexpected room active");
    return { state: room ? room.state : "stopped", map: room?.map, detail: room?.detail,
      limit: response.limit, backup: response.backup, worldReady: response.worldReady,
    };
  }
  async function online(action, options) {
    let result = await call(action, options);
    // A Steam game downloads several gigabytes before its first start.
    const until = Date.now() + (profile.steam ? 25 * 60000 : 125000);
    while (result.state === "starting" && Date.now() < until) {
      await wait(1000);
      result = await call("status");
    }
    check(result.state === "online", "room did not become ready" + (result.detail ? " (" + result.detail + ")" : ""));
    if (!lobby) check(result.limit === 6, "player limit changed");
    if (options?.map) check(result.map === options.map, "map did not change");
    return result;
  }
  // A large world can keep saving after the stop request returns.
  async function halt() {
    let result = await call("stop");
    for (let i = 0; result.state === "stopping" && i < 200; i++) {
      await wait(1000);
      result = await call("status");
    }
    return result;
  }
  try {
    const initial = await call("status");
    check(initial.state === "stopped", "requires an empty host");
  } catch (error) {
    throw new UnsafeHost(error.message);
  }
  let dirty = false;
  try {
    if (!lobby) {
      const configured = await call("configure", {limit:6});
      check(configured.state === "stopped" && configured.limit === 6, "invalid configuration");
    }
    dirty = true;
    const first = await online("start");
    if (maps.length) {
      check(maps.includes(first.map), "unexpected initial map");
      for (const map of maps) {
        if (map !== first.map) await online("map", {map});
      }
    }
    if (profile.steam) {
      check((await halt()).state === "stopped", "room still running");
      await online("start");
    } else await online("restart");
    const stopped = await halt();
    check(stopped.state === "stopped", "room still running");
    dirty = false;
    if (!lobby && !ownerWorld) {
      const snapshot = await call("backup");
      check(snapshot.backup === true, "no backup");
      const changed = await call("configure", {limit:4});
      check(changed.limit === 4, "configuration did not change");
      const restored = await call("restore");
      check(restored.limit === (world ? 4 : 6), "unexpected restored limit");
      if (world) check(restored.worldReady === true, "world not restored");
    }
  } finally {
    if (dirty) {
      try {
        const stopped = await halt();
        check(stopped.state === "stopped", "cleanup failed");
      } catch {
        throw new UnsafeHost("cleanup failed");
      }
    }
  }
}

async function runRooms(rows, send, report, results = {}, installed = null, cleanup = () => {}) {
  let failures = 0, attempted = 0;
  // Check Forge ownership on the primary pipe before addressing secondary rooms.
  const ordered = [...rows].sort((a,b) => Number(b.game === "openarena") - Number(a.game === "openarena"));
  for (const row of ordered) {
    if (installed && !installed.has(row.game)) {
      results[row.game] = "missing";
      report(row.game + " · " + (row.requiresData ? "owner files required" : "package missing"));
      if (!row.requiresData) { attempted++; failures++; }
      continue;
    }
    let result = "passed", abort = false;
    const start = Date.now();
    attempted++;
    try { await exercise(row, send); }
    catch (error) {
      failures++;
      result = error.message;
      abort = error instanceof UnsafeHost;
    }
    results[row.game] = result === "passed" ? "passed" : "failed";
    // Make room for the next Steam download on the disposable runner.
    if (row.steam && !abort) cleanup(row.game);
    report([row.game, row.port, result, Math.round((Date.now()-start)/1000) + "s"].join(" · "));
    if (abort) break;
  }
  const summary = (attempted - failures) + " passed, " + failures + " failed, " +
    (rows.length - attempted) + " untested";
  report(summary);
  if (failures) throw Error(summary);
}

async function main() {
  const env = process.env;
  if (env.GITHUB_ACTIONS !== "true" || env.PB_RUNNER_ENVIRONMENT !== "github-hosted" ||
      env.PB_ALL_ROOMS !== "true") throw Error("Explicit disposable runner approval required");
  const rows = profiles(process.platform);
  const send = process.platform === "win32" ? windowsTransport() : ubuntuTransport;
  const installed = process.platform === "linux" ? new Set(JSON.parse(execFileSync(
    "sudo", ["-n","-u","pbconnector","python3","-I","-B","-c",
      "import runpy,json; print(json.dumps(runpy.run_path('/usr/local/bin/playbound-connector')['capabilities']()['games']))"],
    {encoding:"utf8",timeout:30000}))) : null;
  const results = Object.fromEntries(rows.map(row => [row.game,"untested"]));
  const report = line => {
    console.log(line);
    if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, "- " + line + "\n");
  };
  try {
    await runRooms(rows, send, report, results, installed, game =>
      execFileSync("sudo", ["-n", "rm", "-rf", "--", "/var/lib/playbound/steam/" + game.replace(":", "-")]));
  } finally {
    const builds = require("./machine-builds.cjs").builds();
    fs.writeFileSync(require("node:path").join(env.RUNNER_TEMP,"rooms.json"), JSON.stringify({
      image:env.PB_IMAGE, run:env.GITHUB_RUN_ID, attempt:env.GITHUB_RUN_ATTEMPT,
      commit:env.GITHUB_SHA, digest:process.platform==="linux"?builds.ubuntu:builds.windows, results
    }), {flag:"wx"});
  }
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { profiles, exercise, runRooms };
