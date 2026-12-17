// Run only as a non-root user in a private network namespace with a fresh
// GAME_HOST_GAMES_DIR. No host credentials are needed for a restored tree.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { generateRconPassword, sendRoomRcon } from "../rcon.js";
import { queryRoomOccupancy } from "../playerQueries.js";
import { verifyInstallation } from "../installationTargets.js";
import { resolveRecipe } from "../recipes.js";

const slug = process.argv[2];
assert.ok(process.getuid() !== 0 && process.env.PLAYBOUND_SOURCE_STAGING === "1");
assert.ok(Object.values(os.networkInterfaces()).flat().every(iface => iface.internal));
const [map, next] = new Map([
  ["fistful-of-frags", ["fof_depot", "fof_impact"]],
  ["no-more-room-in-hell", ["nmo_broadway", "nmo_cabin"]],
]).get(slug);
const { binary, recipe } = resolveRecipe(slug);
const dir = path.join(process.env.GAME_HOST_GAMES_DIR, slug);
assert.equal(recipe.cwd(), dir);
const build = verifyInstallation(dir, slug);
const port = recipe.portStart;
const room = {
  gameSlug: slug, port, rcon: recipe.rcon, rconPassword: generateRconPassword(),
  testSpawn: true, name: "PlayBound Private Test", settings: { maxPlayers: 6, map, mp_timelimit: 22 },
};
const args = recipe.args(port, room);
assert.ok(!args.join(" ").includes(room.rconPassword));
let child;
async function waitForMap(target) {
  for (let n = 0; n < 45; n++) {
    await sleep(1000);
    assert.ok(child.exitCode === null && child.signalCode === null, "Server stopped early");
    const status = await sendRoomRcon(room, "status").catch(() => "");
    if (status.includes(room.name) && status.includes(target)) return;
  }
  throw Error("Console did not confirm " + target);
}
try {
  recipe.prepareSpawn(port, room);
  child = spawn(binary, args, { cwd: dir, env: { PATH: "/usr/bin:/bin", ...recipe.spawnEnv(port,room) }, stdio: "ignore" });
  await waitForMap(map);
  for (const command of recipe.afterStartCommands(room)) await sendRoomRcon(room, command);
  assert.match(await sendRoomRcon(room, "mp_timelimit"), /"22"/);
  const counts = await queryRoomOccupancy(room);
  assert.equal(counts?.players, 0);
  assert.equal(counts?.maxPlayers, 6);
  await sendRoomRcon(room, "changelevel " + next).catch(() => {});
  await waitForMap(next);
  console.log({ slug, build, counts, map, next, timeLimit: 22 });
} finally {
  if (child?.pid) {
    child.kill("SIGTERM");
    await sleep(1600);
    if (child.exitCode === null && !child.signalCode) child.kill("SIGKILL");
  }
  recipe.cleanupTestConfig();
}
