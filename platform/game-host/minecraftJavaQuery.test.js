import assert from "node:assert/strict";
import net from "node:net";
import { once } from "node:events";
import { test } from "node:test";
import { queryRoomOccupancy } from "./playerQueries.js";

test("Minecraft Java reads a split status packet and leaves missing player counts unknown", async t => {
  let state = { players: { online: 3, max: 12 } };
  const server = net.createServer(socket => {
    socket.once("data", () => {
      const json = Buffer.from(JSON.stringify(state));
      const body = Buffer.concat([Buffer.from([json.length + 2, 0, json.length]), json]);
      socket.write(body.subarray(0, 2));
      setImmediate(() => socket.end(body.subarray(2)));
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const room = { gameSlug: "minecraft", editionSlug: "java", port: server.address().port };
  assert.deepEqual(await queryRoomOccupancy(room), { players: 3, maxPlayers: 12, bots: 0 });
  state = { players: { online: 0, max: 12 } };
  assert.equal((await queryRoomOccupancy(room)).players, 0);
  state = { description: "player count hidden" };
  assert.equal(await queryRoomOccupancy(room), null);
  assert.equal(await queryRoomOccupancy({ ...room, editionSlug: "unknown" }), null);
});
