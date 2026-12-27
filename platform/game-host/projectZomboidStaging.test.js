import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseZomboidPlayers, firstZomboidConsoleInput, prepareZomboidStaging } from "./projectZomboidStaging.js";

test("Zomboid reapplies managed settings without changing other options or the shared depot", t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-pz-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, "room");
  const ini = path.join(dir, "Server", "PlayBound.ini");
  fs.mkdirSync(path.dirname(ini), { recursive: true });
  fs.writeFileSync(ini, "PVP=false\nMaxPlayers=40\n");
  const vm = JSON.stringify({ vmArgs: ["-Xmx8g","-Dzomboid.steam=1","-Djava.awt.headless=true"], mainClass: "zombie/network/GameServer", classpath: ["java/.","java/projectzomboid.jar"] });
  fs.writeFileSync(path.join(home, "ProjectZomboid64.json"), vm);
  const run = () => prepareZomboidStaging(dir, home, 32801, 6, "Test");
  const args = run();
  const config = fs.readFileSync(ini, "utf8");
  assert.match(config, /^PVP=false$/m);
  assert.match(config, /^MaxPlayers=6$/m);
  assert.match(config, /^UDPPort=32802$/m);
  assert.ok(!args.includes("-Xmx8g") && !args.includes("-Dzomboid.steam=1"));
  assert.ok(args.includes("-cachedir=" + dir));
  const steamArgs = prepareZomboidStaging(dir, home, 32801, 6, "Test", true);
  assert.ok(steamArgs.includes("-Dzomboid.steam=1"));
  assert.ok(!steamArgs.includes("-nosteam") && !steamArgs.includes("-Dzomboid.steam=0"));
  run();
  assert.equal(fs.readFileSync(ini, "utf8"), config);
  assert.equal(fs.readFileSync(path.join(home, "ProjectZomboid64.json"), "utf8"), vm);
  const input = firstZomboidConsoleInput(dir);
  assert.equal(input, firstZomboidConsoleInput(dir));
  assert.match(input, /^([0-9a-f]{48})\n\1\n$/);
  fs.mkdirSync(path.join(dir, "db"));
  fs.writeFileSync(path.join(dir, "db", "PlayBound.db"), "existing account");
  assert.equal(firstZomboidConsoleInput(dir), "");
});

test("Zomboid occupancy requires a fresh native player-list response", () => {
  assert.deepEqual(parseZomboidPlayers("Players connected (0): "), { players: 0, maxPlayers: null, bots: 0 });
  assert.equal(parseZomboidPlayers("LOG  : General      f:0 st:4,882,093,997> Players connected (2): \n-A\n-B").players, 2);
  assert.equal(parseZomboidPlayers("Chat: Players connected (0):"), null);
  assert.equal(parseZomboidPlayers("SERVER STARTED"), null);
});

test("the reviewed Workshop set is reversible and never overwrites a custom selection", t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-pz-workshop-"));
  t.after(() => fs.rmSync(home, {recursive:true, force:true}));
  fs.writeFileSync(path.join(home, "ProjectZomboid64.json"), JSON.stringify({vmArgs:[],classpath:[],mainClass:"server"}));
  const run = (enabled, steam=true) => prepareZomboidStaging(home,home,32801,4,"Test",steam,enabled);
  const ini = path.join(home, "Server/PlayBound.ini");
  assert.throws(() => run("custom"), /Invalid Workshop/);
  assert.throws(() => run(true, false), /needs Steam/);
  run(true);
  run(true);
  assert.match(fs.readFileSync(ini,"utf8"), /^WorkshopItems=3077900375;2896041179;2503622437$/m);
  run(false);
  assert.doesNotMatch(fs.readFileSync(ini,"utf8"), /SkillRecoveryJournal/);
  fs.appendFileSync(ini, "Mods=Other\n");
  assert.throws(() => run(true), /Review existing/);
  assert.match(fs.readFileSync(ini,"utf8"), /Mods=Other/);
});
