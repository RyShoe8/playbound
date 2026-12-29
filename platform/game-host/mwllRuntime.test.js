import test from "node:test";
import assert from "node:assert/strict";
import dgram from "node:dgram";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MWLL_MAPS, mwllRecipe } from "./mwllRuntime.js";
import { parseCrysisWarsInfo, queryRoomOccupancy } from "./playerQueries.js";
import { recipes } from "./recipes.js";

const slug = "mechwarrior-living-legends";
const reply = (stamp, port, fields = {}) => Buffer.concat([Buffer.from([0]), stamp, Buffer.from(
  Object.entries({ hostname: "Friends", gamename: "crysiswars", hostport: port, mapname: "TC_Marshes", numplayers: 3, maxplayers: 16, modversion: "0.20.2", ...fields })
    .flat().join("\0") + "\0\0\0\0", "latin1")]);

test("rooms use the shared files and one private folder per port", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-mwll-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const recipe = mwllRecipe({ root: path.join(dir, "games"), home: dir });
  assert.equal(recipe.resolveBinary(recipe.binaries), null);
  fs.mkdirSync(path.dirname(recipe.binaries[0]), { recursive: true });
  fs.writeFileSync(recipe.binaries[0], "x");
  assert.equal(recipe.resolveBinary(recipe.binaries), "/usr/bin/python3");
  const party = { partyId: "party1", name: "Ryan's \n Room", settings: { map: "../../x", maxPlayers: 99 } };
  await recipe.prepareSpawn(28563, party);
  const folder = fs.lstatSync(recipe.cwd(28563));
  assert.ok(folder.isDirectory());
  assert.notEqual(recipe.cwd(28563), recipe.cwd(28564));
  if (process.platform !== "win32") assert.equal(folder.mode & 0o777, 0o700);
  const args = recipe.args(28563, party);
  assert.ok(fs.existsSync(args[1]), "the bootstrap ships beside the agent");
  assert.equal(args[3], path.join(recipe.cwd(28563), "runtime"));
  assert.deepEqual(JSON.parse(args[5]), { name: "Ryans  Room", map: "TC_Marshes", maxPlayers: 32 });
  for (const rental of [{ customerOwned: true }, { identityProfile: slug + "-unix-v1" }]) {
    assert.throws(() => recipe.args(28563, { ...party, ...rental }), /Isolated/);
    await assert.rejects(recipe.prepareSpawn(28563, { ...party, ...rental }), /Isolated/);
  }
});

test("the recipe's ports match the public lease range", () => {
  const lease = JSON.parse(fs.readFileSync(new URL("./network/room-ports.json", import.meta.url)))[slug];
  assert.deepEqual([lease.first, lease.last, lease.stride, lease.public], [recipes[slug].portStart, recipes[slug].portEnd, 1, ["udp"]]);
  assert.equal(new Set(MWLL_MAPS).size, 39);
});

test("a room is ready only once it answers the player query", async () => {
  const child = { exitCode: null, signalCode: null };
  assert.equal(await recipes[slug].waitReady({}, child, 5000, async () => ({ players: 0, maxPlayers: 16 })), true);
  const room = {settings:{maxPlayers:6}};
  assert.equal(await recipes[slug].waitReady(room, child, 5000, async () => ({players:0,maxPlayers:6})), true);
  assert.equal(await recipes[slug].waitReady(room, child, 1, async () => ({players:0,maxPlayers:12})), false);
  const closing = {...child};
  assert.equal(await recipes[slug].waitReady(room, closing, 5000, async () => {
    closing.signalCode = "SIGINT";
    return {players:0,maxPlayers:6};
  }), false);
  assert.equal(await recipes[slug].waitReady({}, { ...child, exitCode: 1 }, 5000, async () => null), false);
  assert.equal(await recipes[slug].waitReady({}, child, 1, async () => null), false);
});

test("player counts need this query's stamp, this game and this port", () => {
  const stamp = Buffer.from("ABCD");
  assert.deepEqual(parseCrysisWarsInfo(reply(stamp, 28560), stamp, 28560), { players: 3, maxPlayers: 16, bots: 0 });
  assert.equal(parseCrysisWarsInfo(reply(Buffer.from("ZZZZ"), 28560), stamp, 28560), null);
  assert.equal(parseCrysisWarsInfo(reply(stamp, 28561), stamp, 28560), null);
  for (const fields of [{ gamename: "other" }, { numplayers: "" }, { numplayers: 17 }, { maxplayers: 0 }])
    assert.equal(parseCrysisWarsInfo(reply(stamp, 28560, fields), stamp, 28560), null);
  assert.equal(parseCrysisWarsInfo(reply(stamp, 28560).subarray(0, 60), stamp, 28560), null);
});

test("the agent asks the room on its own game port", async t => {
  const server = dgram.createSocket("udp4");
  t.after(() => server.close());
  await new Promise(resolve => server.bind(0, "127.0.0.1", resolve));
  const { port } = server.address();
  server.on("message", (packet, peer) => {
    assert.deepEqual([...packet.subarray(0, 3), ...packet.subarray(7)], [0xfe, 0xfd, 0, 0xff, 0xff, 0xff]);
    server.send(reply(packet.subarray(3, 7), port), peer.port, peer.address);
  });
  assert.deepEqual(await queryRoomOccupancy({ gameSlug: slug, port }), { players: 3, maxPlayers: 16, bots: 0 });
});
