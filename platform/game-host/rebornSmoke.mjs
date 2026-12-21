// Run only in an isolated Linux network namespace with lo up, as the host service user.
import { networkInterfaces } from "node:os";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { rebornRecipe, rebornOccupancy } from "./battlefield1943.js";
import { gameEnvironment } from "./gameEnvironment.js";
import { isLinuxPortBound } from "./portReadiness.js";

assert(Object.values(networkInterfaces()).flat().every(ip => ip.internal));
const recipe = rebornRecipe(process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games", process.env.HOME);
const bin = recipe.resolveBinary(recipe.binaries);
assert(bin);
const children = [];
try {
  for (const [i, name] of ["party", "community", "subscription"].entries()) {
    const ctx = { testSpawn: true, partyId: "smoke-" + name, editionSlug: "reborn",
      managed: i > 0, customerOwned: i === 2, settings: { maxPlayers: [4, 16, 8][i], map: ["wake","iwo","guadalcanal"][i] } };
    const port = 18300 + i;
    await recipe.prepareSpawn(port, ctx);
    const cwd = recipe.cwd(port, ctx);
    const room = { cwd, port, processStartedAt: Date.now() };
    const child = spawn(bin, recipe.args(port, ctx), { cwd, env: gameEnvironment(process.env, recipe.spawnEnv(port, ctx)), stdio: "inherit" });
    children.push({ child, port });
    assert(await recipe.waitReady(room, child, 45000), name);
    const population = rebornOccupancy(room);
    assert.equal(population.players, 0);
    assert.equal(population.maxPlayers, ctx.settings.maxPlayers);
    console.log(name, port, population);
  }
} finally {
  await Promise.all(children.map(async ({child, port}) => {
    if (child.exitCode === null && !child.signalCode) {
      const exit = once(child, "exit");
      child.kill("SIGTERM");
      await exit;
    }
    assert(!isLinuxPortBound(port, "udp"));
  }));
}
