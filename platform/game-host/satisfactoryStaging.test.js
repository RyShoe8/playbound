import { parseSatisfactoryOccupancy } from "./satisfactoryReadiness.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { worldDataDirectory, createWorldBackup, restoreWorldBackup } from "./dedicatedDataBackups.js";

test("Satisfactory uses a private network and backs up only the selected room's worlds", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-factory-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = home;
  process.env.PLAYBOUND_SATISFACTORY_STAGING = "1";
  const { recipes } = await import("./recipes.js");
  const room = { customerOwned: true, partyId: "1".repeat(24) };
  const recipe = recipes.satisfactory;
  if (Object.values(os.networkInterfaces()).flat().some(address => !address.internal)) {
    assert.throws(() => recipe.args(32777, room), /loopback-only/);
  }
  const env = recipe.spawnEnv(32777, room);
  const saves = path.join(env.XDG_CONFIG_HOME, "Epic", "FactoryGame", "Saved", "SaveGames");
  const dir = worldDataDirectory(room.partyId, "satisfactory", home);
  assert.equal(dir, path.join(saves, "server"));
  fs.mkdirSync(dir, { recursive: true });
  const checkpoint = path.join(dir, "PBCheckpoint.sav");
  const settings = path.join(saves, "ServerSettings.32777.sav");
  fs.writeFileSync(checkpoint, "factory");
  fs.writeFileSync(settings, "first settings");
  const backup = createWorldBackup(room.partyId, "satisfactory", 3, home);
  assert.equal(backup.files, 1);
  fs.writeFileSync(checkpoint, "changed factory");
  fs.writeFileSync(settings, "second settings");
  restoreWorldBackup(room.partyId, "satisfactory", backup.id, 3, home);
  assert.equal(fs.readFileSync(checkpoint, "utf8"), "factory");
  assert.equal(fs.readFileSync(settings, "utf8"), "second settings");
});

test("Satisfactory occupancy distinguishes an empty server from missing or inconsistent data", () => {
  assert.deepEqual(parseSatisfactoryOccupancy({numConnectedPlayers: 0, playerLimit: 4}), {players: 0, maxPlayers: 4, bots: 0});
  assert.equal(parseSatisfactoryOccupancy({numConnectedPlayers: 3, playerLimit: 4}).players, 3);
  assert.equal(parseSatisfactoryOccupancy({numConnectedPlayers: 5, playerLimit: 4}), null);
  assert.equal(parseSatisfactoryOccupancy({playerLimit: 4}), null);
});
