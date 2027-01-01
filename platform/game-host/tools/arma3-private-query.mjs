// Private base game only. Check A2S and mission diagnostics independently.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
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
for (const [mission, maxPlayers, port] of [["MP_COOP_m01.Stratis",4,2402], ["MP_COOP_m03.Altis",6,2408]]) {
  const ctx = {
    gameSlug:"arma-3", port, testSpawn:true, partyId:"test" + port, name:"Private test",
    settings:{mission, maxPlayers, password:randomBytes(16).toString("hex")},
  };
  const clear = () => {
    for (let i = 0; i < recipe.portSpan; i++) assert.ok(!isLinuxPortBound(port+i,"udp"), "Port in use");
  };
  clear();
  recipe.prepareSpawn(port,ctx);
  const child = spawn(recipe.binaries[0],recipe.args(port,ctx),{
    cwd:recipe.cwd(port,ctx), env:{PATH:"/usr/bin:/bin",...recipe.spawnEnv(port,ctx)},
    stdio:["ignore","pipe","pipe"],
  });
  let missing = false;
  for (const stream of [child.stdout,child.stderr]) {
    let tail = "";
    stream.on("data", chunk => {
      const text = tail + chunk.toString();
      if (/cannot play\/edit this mission|dependent on downloadable content that has been deleted/i.test(text)) missing = true;
      tail = text.slice(-150);
    });
  }
  const alive = () => child.exitCode === null && !child.signalCode;
  let consecutive = 0;
  try {
    for (let i = 0; i < 50 && alive(); i++) {
      await wait(1000);
      const count = await queryRoomOccupancy(ctx);
      if (!count) { consecutive = 0; continue; }
      assert.deepEqual(count, {players:0, bots:0, maxPlayers});
      assert.ok(isLinuxPortBound(port,"udp") && isLinuxPortBound(port+1,"udp"));
      if (++consecutive === 3) break;
    }
    assert.equal(consecutive, 3, "Missing matching Steam query");
    assert.ok(alive());
  } finally {
    if (alive()) child.kill("SIGINT");
    for (let i = 0; i < 120 && alive(); i++) await wait(100);
    if (alive()) child.kill("SIGTERM");
  }
  assert.equal(child.exitCode, 0, "Server failed to stop cleanly");
  clear();
  console.log(JSON.stringify({mission, port, maxPlayers, consecutive, missingMissionDependency:missing, portsReleased:true}));
  blocked ||= missing;
}
assert.ok(!blocked, "Steam queries passed but the server reported missing mission content");
