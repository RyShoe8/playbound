import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withFirestormParties } from "./firestormRuntime.js";
import { firestormRoom } from "./managedRooms.js";
import { recipes } from "./recipes.js";

test("Firestorm party rooms use the shared files and one private folder per port", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-firestorm-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const engine = path.join(dir, "games/firestorm/Binaries/Win64/UDK.exe"), bootstrap = path.join(dir, "boot");
  const recipe = withFirestormParties({ binaries: [engine], cwd: () => "/", args: () => { throw Error("Isolated managed room required"); } },
    { root: path.join(dir, "games"), home: dir, ...firestormRoom, bootstrap });
  const party = { partyId: "party1", name: "Ryan's \n Room", settings: { map: "../../x", maxPlayers: 99 } };
  assert.equal(recipe.resolveBinary(recipe.binaries, party), null);
  for (const file of [engine, bootstrap, path.join(dir, "games/firestorm/redist/wine-mono-8.1.0-x86.msi")]) {
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, "x");
  }
  assert.equal(recipe.resolveBinary(recipe.binaries, party), "/usr/bin/python3");
  assert.equal(recipe.resolveBinary(recipe.binaries, { ...party, customerOwned: true, identityProfile: "firestorm-unix-v1" }), engine);
  await recipe.prepareSpawn(28523, party);
  assert.equal(fs.statSync(recipe.cwd(28523, party)).mode & 0o777, 0o700);
  assert.equal(recipe.winePrefix(28523, party), path.join(recipe.cwd(28523, party), "home/wine"));
  assert.equal(recipe.winePrefix(28523, { ...party, customerOwned: true }), null);
  const args = recipe.args(28523, party);
  assert.deepEqual(args.slice(0, 2), ["-I", bootstrap]);
  assert.equal(args[4], "28523");
  assert.deepEqual(JSON.parse(args[5]), { name: "Ryans  Room", map: "CQ-Rift", maxPlayers: 16 });
  assert.throws(() => recipe.args(28523, { ...party, customerOwned: true }), /Isolated/);
});

test("Firestorm rentals keep the isolated contract", () => {
  const ctx = { partyId: "0123456789abcdef01234567", managed: true, customerOwned: true, identityProfile: "firestorm-unix-v1", settings: { map: "CQ-Pharaoh", maxPlayers: 12 } };
  assert.deepEqual(recipes.firestorm.args(28520, ctx), []);
  assert.throws(() => recipes.firestorm.args(28521, ctx));
  assert.throws(() => recipes.firestorm.args(28520, { ...ctx, settings: { map: "CNC-Canyon" } }));
});
