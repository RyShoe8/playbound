import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { parseBedrockList } from "./bedrockRuntime.js";
import dgram from "node:dgram";
import { once } from "node:events";
import { test } from "node:test";
import { queryRoomOccupancy } from "./playerQueries.js";

test("Bedrock reads a matching RakNet pong on the managed room port", async t => {
  const socket = dgram.createSocket("udp4");
  socket.bind(0, "127.0.0.1");
  await once(socket, "listening");
  t.after(() => socket.close());
  socket.once("message", (request, peer) => {
    const motd = Buffer.from("MCPE;PlayBound;800;1.21;4;10;123;Arena;Survival;");
    const payload = Buffer.alloc(35 + motd.length);
    payload[0] = 0x1c;
    request.copy(payload, 1, 1, 9);
    request.copy(payload, 17, 9, 25);
    payload.writeUInt16BE(motd.length, 33);
    motd.copy(payload, 35);
    socket.send(payload, peer.port, peer.address);
  });
  const room = { gameSlug: "minecraft", editionSlug: "bedrock", port: socket.address().port };
  assert.deepEqual(await queryRoomOccupancy(room), { players: 4, maxPlayers: 10, bots: 0 });
});

test("Bedrock signaling builds return a fresh player count from their console", async () => {
  const stdout = new PassThrough();
  const stdin = new PassThrough();
  stdin.once("data", command => {
    assert.equal(command.toString(), "list\n");
    stdout.write("[2026-12-14 11:12:42:000 INFO] There are 2/4 players online:\n");
  });
  const room = { gameSlug: "minecraft-bedrock", port: 39132, child: { stdin, stdout, exitCode: null } };
  assert.deepEqual(await queryRoomOccupancy(room), { players: 2, maxPlayers: 4, bots: 0 });
  assert.equal(stdout.listenerCount("data"), 0);
  assert.equal(parseBedrockList("[INFO] Player chat: There are 2/4 players online:"), null);
  assert.equal(parseBedrockList("[2026-12-14 INFO] There are 5/4 players online:"), null);
});
