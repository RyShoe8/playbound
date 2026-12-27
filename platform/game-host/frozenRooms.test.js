import test from "node:test";
import assert from "node:assert/strict";
import { watchFrozenRooms } from "./frozenRooms.js";

const MINUTE = 60_000;
const room = (id, extra = {}) => ({ roomId: id, communityServerId: id, customerOwned: true, ...extra });
function world(...list) {
  const rooms = new Map(list.map(r => [r.roomId, r]));
  const answers = new Map(list.map(r => [r.roomId, true]));
  const seen = [];
  let at = 0;
  return { rooms, answers, seen, async minutes(n) {
    for (let i = 0; i < n; i++) {
      at += MINUTE;
      await watchFrozenRooms(rooms, { now: () => at, onFrozen: r => seen.push(r.roomId),
        count: async r => { if (!answers.get(r.roomId)) throw new Error("timed out"); return { players: 0 }; } });
    }
  } };
}

test("a customer room that answered and then went silent for five minutes is reported once", async () => {
  const w = world(room("a"), room("b"));
  await w.minutes(2);
  w.answers.set("a", false);
  await w.minutes(4);
  assert.deepEqual(w.seen, []);
  await w.minutes(5);
  assert.deepEqual(w.seen, ["a"]);
  assert.equal(w.rooms.get("a").unresponsiveSince, 2 * MINUTE);
  w.answers.set("a", true);
  await w.minutes(1);
  assert.equal(w.rooms.get("a").unresponsiveSince, null);
});

test("rooms that never answered, and rooms PlayBound's scheduler owns, are left alone", async () => {
  const w = world(room("starting"), room("community", { customerOwned: false }), room("fine"));
  w.answers.set("starting", false);
  await w.minutes(1);
  w.answers.set("community", false);
  await w.minutes(30);
  assert.deepEqual(w.seen, []);
});

test("most rooms going silent together is not treated as frozen games", async () => {
  const w = world(room("a"), room("b"), room("c"));
  await w.minutes(1);
  w.answers.set("a", false); w.answers.set("b", false);
  await w.minutes(10);
  assert.deepEqual(w.seen, []);
  assert.equal(w.rooms.get("a").unresponsiveSince, null);
});
