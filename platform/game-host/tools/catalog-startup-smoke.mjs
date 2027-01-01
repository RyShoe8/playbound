// Usage: GAME_HOST_GAMES_DIR=/path/to/trials PLAYBOUND_CATALOG_STAGING=1
// node tools/catalog-startup-smoke.mjs <slug> [slots]. Run unprivileged in a
// fresh network namespace. Does not write production readiness receipts.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readlinkSync, statSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { isolatedNetwork } from "../catalogTrials.js";
import { generateRconPassword } from "../rcon.js";
import { resolveRecipe } from "../recipes.js";
import { queryRoomOccupancy } from "../playerQueries.js";
import { createPortReservations, isLinuxPortBound } from "../portReadiness.js";

assert.ok(process.platform === "linux" && process.getuid() !== 0 && isolatedNetwork());
assert.ok(process.env.GAME_HOST_GAMES_DIR && process.env.PLAYBOUND_CATALOG_STAGING === "1");
const [, , gameSlug, slots = "6"] = process.argv;
const { binary, recipe } = resolveRecipe(gameSlug) ?? {};
assert.ok(binary && recipe.privateTrial, "Missing private installation");
const reservations = createPortReservations((p, protocol) => !isLinuxPortBound(p, protocol));
const port = await reservations.allocate(recipe, gameSlug);
assert.equal(port, recipe.portStart, "Trial ports unavailable");
const ctx = {
  gameSlug, port, ...recipe.startupTestOptions(), testSpawn: true,
  settings: {maxPlayers: Number(slots)}, rcon: recipe.rcon,
  rconPassword: generateRconPassword(),
};
let child, counts;
try {
  await recipe.prepareSpawn?.(port, ctx);
  const args = recipe.args(port, ctx);
  assert.ok(!args.join(" ").includes(ctx.rconPassword));
  child = spawn(resolveRecipe(gameSlug, ctx).binary, args, {
    cwd: recipe.cwd(port, ctx), env: {PATH:"/usr/bin:/bin", ...recipe.spawnEnv(port, ctx)},
    stdio: ["pipe", "pipe", "pipe"],
  });
  await once(child, "spawn");
  child.stdin.on("error", () => {});
  child.stdout.resume();
  child.stderr.resume();
  ctx.child = child;
  const ready = await recipe.waitReady(ctx, child, recipe.startupReadyTimeoutMs, queryRoomOccupancy);
  assert.ok(ready, gameSlug + " did not confirm slots, exit=" + child.exitCode + " signal=" + child.signalCode);
  await sleep(1600);
  counts = await queryRoomOccupancy(ctx);
  assert.equal(counts?.players, 0);
  assert.equal(counts?.maxPlayers, ctx.settings.maxPlayers);
  // A coordinator holds the first room open while starting and stopping a
  // second. No configuration, address, player identity or credentials cross
  // this pipe. Only an extra local query and clean shutdown are possible.
  if (process.argv[4] === "--pair") {
    const input = createInterface({input: process.stdin});
    try {
      const report = async () => {
        const sample = await queryRoomOccupancy(ctx);
        assert.equal(child.exitCode, null);
        assert.equal(child.signalCode, null);
        assert.equal(sample?.players, 0);
        assert.equal(sample?.maxPlayers, ctx.settings.maxPlayers);
        process.stdout.write(JSON.stringify({
          gameSlug, port, players:sample.players, slots:sample.maxPlayers,
          network:readlinkSync("/proc/self/ns/net"),
          storage:statSync(process.env.GAME_HOST_GAMES_DIR).ino,
        }) + "\n");
      };
      await report();
      for await (const command of input) {
        if (command === "stop") break;
        assert.equal(command, "query");
        await report();
      }
    } finally { input.close(); }
  }
} finally {
  if (child?.pid && child.exitCode === null && !child.signalCode) {
    const stopped = once(child, "exit");
    if (recipe.shutdownCommand) child.stdin.write(recipe.shutdownCommand);
    else child.kill("SIGTERM");
    const timeout = setTimeout(() => child.kill("SIGKILL"), 4000);
    try { await stopped; } finally { clearTimeout(timeout); }
  }
  recipe.cleanupTestConfig?.();
  reservations.release(gameSlug, port);
}
assert.notEqual(child.signalCode, "SIGKILL", "Server required a forced stop");
// The kernel may release a socket shortly after the child exit event.
// Check the full reservation, including auxiliary query ports.
for (let p = port; p < port + recipe.portSpan; p++) {
  for (let i = 0; i < 20 && isLinuxPortBound(p, recipe.protocol); i++) await sleep(100);
  assert.equal(isLinuxPortBound(p, recipe.protocol), false, gameSlug + " still using port " + p);
}
process.stdout.write(JSON.stringify({ gameSlug, port, counts, exit: child.exitCode, signal: child.signalCode }) + "\n",
  () => process.exit(0));
