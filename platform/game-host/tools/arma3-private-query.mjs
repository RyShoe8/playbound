// Private base game only. Check A2S and mission diagnostics independently.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { createInterface } from "node:readline";
import { missionEvidence } from "./arma3-mission-evidence.mjs";
import { setTimeout as wait } from "node:timers/promises";
import { createArma3Recipe } from "../arma3.js";
import { catalogTrialsEnabled } from "../catalogTrials.js";
import { queryRoomOccupancy } from "../playerQueries.js";
import { isLinuxPortBound } from "../portReadiness.js";

assert.ok(catalogTrialsEnabled && process.env.PLAYBOUND_ARMA3_STAGING === "1",
  "Use isolated Linux staging with the base server");
const gamesRoot = fs.realpathSync(process.env.GAME_HOST_GAMES_DIR);
assert.ok(gamesRoot.startsWith("/tmp/"), "Use a disposable copy of the game");
const homeRoot = fs.mkdtempSync("/tmp/pb-arma3-");
const recipe = createArma3Recipe({gamesRoot, homeRoot, playerLimit: () => 12, onDemand: () => false});
let blocked = false;
for (const [mission, maxPlayers, port] of [
  ["MP_COOP_m01.Stratis",4,2402], ["MP_COOP_m03.Altis",6,2408],
  ["MP_COOP_m02.Stratis",7,2414], ["MP_COOP_m04.Stratis",8,2420],
  ["MP_Warlords_01.Altis",10,2402],
]) {
  const ctx = {
    gameSlug:"arma-3", port, testSpawn:true, partyId:"test" + port, name:"Private test",
    settings:{mission, maxPlayers, password:randomBytes(16).toString("hex")},
  };
  const clear = () => {
    for (let i = 0; i < recipe.portSpan; i++) assert.ok(!isLinuxPortBound(port+i,"udp"), "Port in use");
  };
  clear();
  recipe.prepareSpawn(port,ctx);
  // Force the mission to load without a human in this isolated trial only.
  const args = recipe.args(port,ctx);
  const config = args.find(s => s.startsWith("-config=")).slice(8);
  assert.ok(config.startsWith(homeRoot + "/"));
  const initial = fs.readFileSync(config, "utf8");
  assert.ok(initial.includes("persistent=0;"));
  fs.writeFileSync(config,initial.replace("persistent=0;", "persistent=1;"));
  const evidence = missionEvidence(mission);
  const child = spawn(recipe.binaries[0],[...args,"-autoInit","-world=empty"],{
    cwd:recipe.cwd(port,ctx), env:{PATH:"/usr/bin:/bin",...recipe.spawnEnv(port,ctx)},
    stdio:["ignore","pipe","pipe"],
  });
  for (const input of [child.stdout,child.stderr]) {
    createInterface({input,crlfDelay:Infinity}).on("line", evidence.observe);
  }
  const alive = () => child.exitCode === null && !child.signalCode;
  let consecutive = 0;
  try {
    for (let i = 0; i < 50 && alive(); i++) {
      await wait(1000);
      if (!evidence.result().started) continue;
      const count = await queryRoomOccupancy(ctx);
      if (!count) { consecutive = 0; continue; }
      assert.deepEqual(count, {players:0, bots:0, maxPlayers});
      assert.ok(isLinuxPortBound(port,"udp") && isLinuxPortBound(port+1,"udp"));
      if (++consecutive === 3) break;
    }
    assert.ok(alive(), "Server exited before verification");
  } finally {
    if (alive()) child.kill("SIGINT");
    for (let i = 0; i < 120 && alive(); i++) await wait(100);
    if (alive()) child.kill("SIGTERM");
  }
  assert.equal(child.exitCode, 0, "Server failed to stop cleanly");
  clear();
  const result = evidence.result();
  console.log(JSON.stringify({mission, port, maxPlayers, consecutive, ...result, portsReleased:true}));
  blocked ||= !result.started || result.missingDependency || consecutive !== 3;
}
assert.ok(!blocked, "Check mission identity, start, dependencies and post-start Steam queries");
