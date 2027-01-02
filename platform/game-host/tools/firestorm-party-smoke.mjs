// Run in a disposable unprivileged service with a read-only game installation.
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { catalogTrialsEnabled } from "../catalogTrials.js";
import { isLinuxPortBound } from "../portReadiness.js";

assert.ok(catalogTrialsEnabled && process.env.HOME === "/tmp");
assert.deepEqual(fs.readdirSync("/sys/class/net"), ["lo"]);
assert.ok(!fs.existsSync("/run/playbound-network/control.sock"));
const home = process.env.HOME = fs.mkdtempSync("/tmp/pb-firestorm-");
const { resolveRecipe } = await import("../recipes.js");
const port = 28520;
for (const [map, maxPlayers] of [["CQ-Rift", 6], ["CQ-Fissure", 10]]) {
  const ctx = { gameSlug:"firestorm", partyId: String(maxPlayers).padStart(24,"0"), settings:{map, maxPlayers} };
  const { recipe, binary } = resolveRecipe("firestorm", ctx);
  assert.equal(binary, "/usr/bin/python3");
  assert.ok(recipe.cwd(port, ctx).startsWith(home + "/"));
  const released = () => {
    for (let i=0; i<3; i++) assert.equal(isLinuxPortBound(port+i,"both"), false);
  };
  released();
  await recipe.prepareSpawn(port, ctx);
  const child = spawn(binary, recipe.args(port, ctx), {
    cwd:recipe.cwd(port, ctx), env:{ HOME:home, PATH:"/usr/bin:/bin" }, detached:true,
    stdio:["ignore","ignore","pipe"],
  });
  let reason = "";
  child.stderr.on("data", chunk => { reason = (reason + chunk).slice(-300); });
  const exit = once(child, "exit");
  try {
    for (let i=0; i<150 && child.exitCode===null && !child.signalCode; i++) {
      if (isLinuxPortBound(port,"udp")) break;
      await sleep(1000);
    }
    assert.ok(isLinuxPortBound(port,"udp"), "No game port: " + reason);
    await sleep(3000);
    assert.ok(isLinuxPortBound(port,"udp") && child.exitCode===null && !child.signalCode);
    console.log({map, requested:maxPlayers, game:port, queryBound:isLinuxPortBound(port+2,"udp")});
  } finally {
    if (child.exitCode===null && !child.signalCode) {
      process.kill(-child.pid, "SIGTERM");
      const timer = setTimeout(() => process.kill(-child.pid, "SIGKILL"), 15000);
      try { await exit; } finally { clearTimeout(timer); }
    }
  }
  child.stderr.destroy();
  const prefix = recipe.cwd(port, ctx) + "/home/wine";
  assert.equal(fs.realpathSync(prefix), prefix);
  const wine = { env:{ PATH:"/usr/bin:/bin", HOME:home, WINEPREFIX:prefix }, timeout:10000 };
  // Finish the disposable prefix before another map reuses this port.
  execFileSync("/usr/bin/wineserver", ["-k"], wine);
  execFileSync("/usr/bin/wineserver", ["-w"], wine);
  assert.ok(child.exitCode === 0 || child.signalCode === "SIGTERM");
  await sleep(1500);
  released();
}
console.log("Both private party launches and port releases passed");