// Verify the real game and console locally, without reading a Klei token or
// creating a public readiness receipt. Run in a disposable private namespace.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isolatedNetwork } from "../catalogTrials.js";
import { queryRoomOccupancy } from "../playerQueries.js";
import { isLinuxPortBound } from "../portReadiness.js";

assert.ok(process.platform === "linux" && process.getuid() !== 0 && isolatedNetwork());
assert.ok(path.isAbsolute(process.env.GAME_HOST_GAMES_DIR || ""));
const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-dst-"));
process.env.HOME = home;
const gameSlug = "dont-starve-together";
try {
  const { resolveRecipe } = await import("../recipes.js");
  const { binary, recipe } = resolveRecipe(gameSlug);
  assert.ok(binary && recipe);
  // Offline clusters silently fall back to 10999 outside 10998–11018.
  // Production allocates a different range for authenticated online rooms.
  const port = 11000;
  const worlds = new Map();
  for (const maxPlayers of [4, 6, 4]) {
    const partyId = "0".repeat(23) + maxPlayers;
    const room = { gameSlug, port, partyId, customerOwned: true, settings: { maxPlayers } };
    assert.match(recipe.startupTestBlocker(partyId), /Klei/);
    const args = recipe.args(port, room);
    const root = args[args.indexOf("-persistent_storage_root") + 1];
    assert.ok(root.startsWith(home + path.sep));
    const cluster = path.join(root, "PlayBound", "Cluster_1");
    fs.mkdirSync(path.join(cluster, "Master"), { recursive: true });
    fs.writeFileSync(path.join(cluster, "cluster.ini"), [
      "[GAMEPLAY]", "game_mode = survival", "max_players = " + maxPlayers, "pause_when_empty = true",
      "[NETWORK]", "cluster_name = Private test", "offline_cluster = true", "lan_only_cluster = true",
      "[MISC]", "console_enabled = true", "",
    ].join("\n"));
    const cwd = recipe.cwd();
    const child = room.child = spawn(binary, args, {
      cwd, env: { HOME: root, PATH: "/usr/bin:/bin", LD_LIBRARY_PATH: path.join(cwd, "lib64") },
    });
    const exit = once(child, "exit");
    child.stdin.on("error", () => {});
    child.stderr.resume();
    child.stdout.resume();
    let verified = false;
    try {
      for (let i = 0; i < 65 && child.exitCode === null && !child.signalCode; i++) {
        await sleep(1000);
        if (!isLinuxPortBound(port, "udp") || !isLinuxPortBound(port + 1, "udp")) continue;
        const result = await queryRoomOccupancy(room);
        if (result?.players === 0 && result.maxPlayers === maxPlayers) {
          await sleep(2000);
          assert.deepEqual(await queryRoomOccupancy(room), result);
          // An empty server may shut down before its first automatic save.
          child.stdin.write("c_save()\n");
          const saves = path.join(cluster, "Master/save/session");
          for (let n = 0; n < 30; n++) {
            if (fs.existsSync(saves) && fs.readdirSync(saves).some(id =>
              /^[0-9A-F]{16}$/i.test(id) && fs.readdirSync(path.join(saves, id)).some(name => /^\d+$/.test(name)))) break;
            await sleep(500);
          }
          verified = true;
          break;
        }
      }
    } finally {
      if (child.stdin.writable) child.stdin.write(recipe.shutdownCommand);
      const timer = setTimeout(() => child.kill("SIGKILL"), recipe.shutdownGraceMs);
      try { assert.deepEqual(await exit, [0, null]); } finally { clearTimeout(timer); }
    }
    assert.ok(verified, "No confirmed local server count");
    for (let p = port; p < port + recipe.portSpan; p++) assert.equal(isLinuxPortBound(p, "udp"), false);
    const sessions = path.join(cluster, "Master/save/session");
    const ids = fs.readdirSync(sessions).filter(id => /^[0-9A-F]{16}$/i.test(id));
    assert.equal(ids.length, 1, "Expected one saved world per room");
    const [world] = ids;
    assert.ok(fs.readdirSync(path.join(sessions, world)).some(name => /^\d+$/.test(name) &&
      fs.statSync(path.join(sessions, world, name)).size > 0), "Missing world checkpoint");
    if (worlds.has(partyId)) {
      assert.equal(world, worlds.get(partyId), "Returning party lost its world");
    } else {
      assert.ok(![...worlds.values()].includes(world), "Another party owns this world");
      worlds.set(partyId, world);
    }
    console.log("Offline DST passed 0/" + maxPlayers, "UDP", port, "and shutdown");
  }
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
