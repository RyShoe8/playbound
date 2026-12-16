import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dgram from "node:dgram";
import { createArma3Recipe } from "./arma3.js";
import { queryRoomOccupancy } from "./playerQueries.js";

test("Arma 3 isolates rooms, caps slots and refuses absent CWR dependencies", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-arma3-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const recipe = createArma3Recipe({ gamesRoot: root, homeRoot: path.join(root, "home"), playerLimit: () => 8 });
  const ctx = { partyId: "party", settings: { password: "private", maxPlayers: 12 } };
  for (const dir of ["addons", "keys"]) {
    const folder = path.join(root, "arma-3", dir);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "fixture"), "");
  }
  fs.writeFileSync(recipe.binaries[0], "", { mode: 0o700 });
  // Windows stat exposes the writable bit for every class, regardless of
  // POSIX mode. Check the exclusive creation request on every OS.
  const writes = t.mock.method(fs, "writeFileSync");
  recipe.prepareSpawn(2402, ctx);
  const config = recipe.args(2402, ctx).find(arg => arg.startsWith("-config=")).slice(8);
  assert.match(fs.readFileSync(config, "utf8"), /maxPlayers=8;/);
  const configWrite = writes.mock.calls.find(call => call.arguments[1] === fs.readFileSync(config, "utf8"));
  assert.deepEqual(configWrite?.arguments[2], { flag: "wx", mode: 0o600 });
  if (process.platform !== "win32") assert.equal(fs.statSync(config).mode & 0o777, 0o600);
  assert.equal(recipe.args(2402, ctx).join(" ").includes("private"), false);
  assert.throws(() => recipe.prepareSpawn(2402, { ...ctx, editionSlug: "cold-war-rearmed-iii" }));
  assert.throws(() => recipe.prepareSpawn(2402, { ...ctx, customerOwned: true }));
  assert.throws(() => recipe.prepareSpawn(2402, { ...ctx, name: 'x";' }));
  assert.throws(() => recipe.args(2402, { ...ctx, editionSlug: "fdfmod" }));
});

test("Arma 3 waits for the query port and subtracts bots", async t => {
  const server = dgram.createSocket("udp4");
  await new Promise(resolve => server.bind(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const packet = Buffer.concat([Buffer.from([255,255,255,255,73,17]), Buffer.from("Test\0Altis\0arma3\0Arma 3\0"),Buffer.from([0,0,5,12,2])]);
  packet.writeUInt16LE(107410 & 0xffff, packet.length - 5);
  server.on("message", (_, remote) => server.send(packet, remote.port, remote.address));
  const room = { gameSlug: "arma-3", port: server.address().port - 1 };
  assert.deepEqual(await queryRoomOccupancy(room), { players: 3, maxPlayers: 12, bots: 2 });
  packet.writeUInt16LE(730, packet.length - 5);
  assert.equal(await queryRoomOccupancy(room), null);
});

test("the Workshop preset is ordered and readiness requires a live query", async () => {
  const recipe = createArma3Recipe({ gamesRoot: "/games", homeRoot: "/profiles", playerLimit: () => 16 });
  const args = recipe.args(2408, { partyId: "room2", editionSlug: "cold-war-rearmed-iii" });
  assert.equal(args.at(-1), "-mod=workshop/450814997;workshop/497660133;workshop/497661914;workshop/541888371;workshop/583496184;workshop/2316343124");
  const live = { exitCode: null, signalCode: null };
  const room = { port: 2408 };
  assert.equal(await recipe.waitReady(room, live, 1000, async () => ({ players: 0 })), true);
  assert.equal(await recipe.waitReady(room, live, 0, async () => null), false);
  assert.equal(await recipe.waitReady(room, live, 1000, async () => {
    live.exitCode = 1;
    return { players: 0 };
  }), false);
});
