import assert from "node:assert/strict";
import { test } from "node:test";
import dgram from "node:dgram";
import { parseDDNetInfo, queryTeeworlds, queryRoomOccupancy } from "./playerQueries.js";

const info = (players) => Buffer.concat([
  Buffer.from("inf3"), Buffer.from([1]),
  ...["0.7", "Fixture", "host", "dm1", "dm"].map(text => Buffer.from(text + "\0")),
  Buffer.from([0, 0, players, 4]),
]);

async function server(t, host, spoof = false) {
  const socket = dgram.createSocket("udp4");
  await new Promise((resolve, reject) => { socket.once("error", reject); socket.bind(0, host, resolve); });
  t.after(() => socket.close());
  let fake;
  if (spoof) {
    fake = dgram.createSocket("udp4");
    await new Promise(resolve => fake.bind(0, host, resolve));
    t.after(() => fake.close());
  }
  socket.on("message", (message, peer) => {
    if (message.length > 7 && message[7] === 5) {
      const token = Buffer.alloc(12);
      token[0] = 4;
      token[7] = 5;
      token.fill(0x23, 8);
      if (fake) {
        fake.send(info(0), peer.port, peer.address);
        setTimeout(() => socket.send(token, peer.port, peer.address), 20);
      } else socket.send(token, peer.port, peer.address);
    } else if (message.includes(Buffer.from("gie3"))) socket.send(info(2), peer.port, peer.address);
  });
  return socket.address().port;
}

test("Teeworlds default loopback handshake still reports actual occupancy", async t => {
  assert.deepEqual(await queryTeeworlds(await server(t, "127.0.0.1")), { players: 2, maxPlayers: 4 });
});
test("Teeworlds can query an explicit IPv4 host and ignores a forged empty reply from another port", async t => {
  assert.deepEqual(await queryTeeworlds(await server(t, "127.0.0.1", true), { host: "127.0.0.1" }), { players: 2, maxPlayers: 4 });
});
test("Teeworlds sends both handshake steps to the selected IPv4 address", { skip: process.platform !== "linux" }, async t => {
  assert.deepEqual(await queryTeeworlds(await server(t, "127.0.0.2"), { host: "127.0.0.2" }), { players: 2, maxPlayers: 4 });
});
test("filtered managed rooms require their public host; absent configuration is unknown", async t => {
  const port = await server(t, "127.0.0.1");
  assert.deepEqual(await queryRoomOccupancy({ gameSlug: "teeworlds", port, networkProfile: "public-game-v1", host: "127.0.0.1" }), { players: 2, maxPlayers: 4 });
  assert.equal(await queryRoomOccupancy({ gameSlug: "teeworlds", port, networkProfile: "public-game-v1" }), null);
});
test("Teeworlds rejects invalid endpoints as unknown rather than empty or an exception", async () => {
  for (const port of [0, -1, 65536, NaN, 1.5, "8303"]) assert.equal(await queryTeeworlds(port), null);
  for (const host of ["localhost", "::1", "https://example.com", "127.0.0.1;id", null]) assert.equal(await queryTeeworlds(8303, { host }), null);
});

function ddnetInfo(players, capacity, clients = players) {
  const fields = ["iext1", "0.6.4, 19.1", "PlayBound", "dm1", "-233464210", "5805",
    "DDraceNetwork", 0, players, capacity, clients, capacity, "", ""];
  return Buffer.concat([Buffer.alloc(10, 0xff), Buffer.from(fields.join("\0"))]);
}

test("DDNet reads decimal counts, excludes spectators and preserves larger capacities", () => {
  assert.deepEqual(parseDDNetInfo(ddnetInfo(0, 6)), { players: 0, maxPlayers: 6 });
  assert.deepEqual(parseDDNetInfo(ddnetInfo(21, 64, 23)), { players: 21, maxPlayers: 64 });
  for (const packet of [info(2), ddnetInfo(1, 6).subarray(0, -3), ddnetInfo("", 6),
    ddnetInfo(7, 6), ddnetInfo(2, 6, 1), ddnetInfo(1, 65)]) {
    assert.equal(parseDDNetInfo(packet), null);
  }
});

test("DDNet requests extended info and requires the configured endpoint", async t => {
  const socket = dgram.createSocket("udp4");
  await new Promise(resolve => socket.bind(0, "127.0.0.1", resolve));
  t.after(() => socket.close());
  socket.on("message", (message, peer) => {
    assert.equal(message.toString("hex"), "786500000000ffffffff6769653301");
    socket.send(ddnetInfo(0, 32), peer.port, peer.address);
  });
  const room = { gameSlug: "ddnet", port: socket.address().port };
  assert.deepEqual(await queryRoomOccupancy(room), { players: 0, maxPlayers: 32 });
  room.networkProfile = "public-game-v1";
  assert.equal(await queryRoomOccupancy(room), null);
  assert.deepEqual(await queryRoomOccupancy({ ...room, host: "127.0.0.1" }), { players: 0, maxPlayers: 32 });
});
