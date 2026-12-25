import test from "node:test";
import assert from "node:assert/strict";
import { closeIdleRooms } from "./idleRooms.js";

const HOUR = 3_600_000;

async function sweep(room, count, at = 5 * HOUR) {
  const rooms = new Map([[room.roomId, room]]), stopped = [];
  await closeIdleRooms(rooms, { limitMs: 4 * HOUR, count, stop: r => stopped.push(r.roomId), now: () => at });
  return stopped;
}

test("a quiet room closes only when nobody is on it", async () => {
  const quiet = () => ({ roomId: "a", createdAt: 0 });
  assert.deepEqual(await sweep(quiet(), async () => ({ players: 0 })), ["a"]);
  assert.deepEqual(await sweep(quiet(), async () => null), ["a"]);
  assert.deepEqual(await sweep(quiet(), () => { throw Error("no answer"); }), ["a"]);
  const busy = quiet();
  assert.deepEqual(await sweep(busy, async () => ({ players: 2 })), []);
  // It is checked again half an hour later, not after another full limit.
  assert.deepEqual(await sweep(busy, async () => ({ players: 0 }), 5.4 * HOUR), []);
  assert.deepEqual(await sweep(busy, async () => ({ players: 0 }), 5.6 * HOUR), ["a"]);
});

test("active and managed rooms are never asked", async () => {
  const never = () => assert.fail("queried");
  assert.deepEqual(await sweep({ roomId: "a", createdAt: 0, lastActivityAt: 2 * HOUR }, never), []);
  assert.deepEqual(await sweep({ roomId: "a", createdAt: 0, communityServerId: "b" }, never), []);
});

test("a room that ended during the check is left alone", async () => {
  const room = { roomId: "a", createdAt: 0 }, rooms = new Map([["a", room]]);
  await closeIdleRooms(rooms, {
    limitMs: HOUR, now: () => 5 * HOUR, stop: () => assert.fail("stopped"),
    count: async () => { rooms.delete("a"); return null; },
  });
});
