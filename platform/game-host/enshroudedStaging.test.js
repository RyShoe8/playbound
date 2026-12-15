import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { prepareEnshrouded, worldRunning } from "./enshroudedStaging.js";
import { createWorldBackup, restoreWorldBackup, worldDataDirectory } from "./dedicatedDataBackups.js";
import { parseA2sOccupancy } from "./a2sQuery.js";

test("Enshrouded Steam replies require the expected folder when the game ID is zero", () => {
  const packet = Buffer.concat([Buffer.from([255,255,255,255,73,17]), Buffer.from("Room\0\0Enshrouded\0Enshrouded\0"), Buffer.from([0,0,2,4,0])]);
  assert.deepEqual(parseA2sOccupancy(packet, 1203620 & 65535, "Enshrouded"), {players: 2, maxPlayers: 4, bots: 0});
  assert.equal(parseA2sOccupancy(packet, 1203620 & 65535, "Other"), null);
});

test("Enshrouded isolates role passwords, Wine data and world snapshots", {skip: process.platform === "win32"}, t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-enshrouded-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const id = "b".repeat(24);
  const world = worldDataDirectory(id, "enshrouded", home);
  const dir = path.dirname(world);
  fs.mkdirSync(world, {recursive:true});
  const master = path.join(home, "master");
  fs.mkdirSync(master);
  const config = "enshrouded_server.json";
  const server = path.join(dir, config);
  const prepare = () => prepareEnshrouded(master, dir, 33637, "Private", 40);
  assert.throws(prepare, /Incomplete/);
  for (const file of ["enshrouded_server.exe","enshrouded_server.kfc","enshrouded_server_000.dat","steam_api64.dll",config]) {
    fs.writeFileSync(path.join(master, file), "publisher");
  }
  prepare();
  const data = JSON.parse(fs.readFileSync(server));
  assert.equal(data.slotCount, 16);
  assert.equal(data.queryPort, 33637);
  assert.equal(data.saveDirectory, "./savegame");
  data.userGroups = [{name:"Friend",password:"private"}];
  fs.writeFileSync(server, JSON.stringify(data));
  prepare();
  assert.deepEqual(JSON.parse(fs.readFileSync(server)).userGroups, data.userGroups);
  const save = path.join(world, "world0.ksd");
  fs.writeFileSync(save, "original");
  const snapshot = createWorldBackup(id, "enshrouded", 3, home);
  assert.equal(snapshot.files, 1);
  fs.writeFileSync(save, "changed");
  restoreWorldBackup(id, "enshrouded", snapshot.id, 3, home);
  assert.equal(fs.readFileSync(save, "utf8"), "original");
  fs.unlinkSync(server);
  fs.symlinkSync(path.join(master, config), server);
  assert.throws(prepare, /Unsafe/);
  assert.equal(fs.readFileSync(path.join(master, config), "utf8"), "publisher");
});

test("Steam alone cannot mark a loading or stale Enshrouded world ready", async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "pb-enshrouded-log-"));
  t.after(() => fs.rmSync(cwd, {recursive:true, force:true}));
  const room = { cwd, processStartedAt: Date.now() - 5000 };
  assert.equal(await worldRunning(room), false);
  fs.mkdirSync(path.join(cwd, "logs"));
  const log = path.join(cwd, "logs", "enshrouded_server.log");
  fs.writeFileSync(log, "[game_server] Switching state from Load to LoadEcsScene");
  assert.equal(await worldRunning(room), false);
  fs.appendFileSync(log, "\n[game_server] Switching state from LoadEcsScene to Run after 510 ms");
  assert.equal(await worldRunning(room), true);
  assert.equal(await worldRunning({...room, processStartedAt: Date.now()+10000}), false);
});
