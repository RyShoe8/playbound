import assert from "node:assert/strict";
import { test } from "node:test";
import { valheimLogOccupancy } from "./valheimReadiness.js";

test("Valheim uses a recent native summary only until the next connection change", () => {
  const now = new Date(2026, 11, 14, 12, 0, 30).getTime();
  const stamp = "12/14/2026 12:00:00: ";
  const summary = stamp + " Connections 2 ZDOS:170678  sent:0 recv:0";
  const read = (...lines) => valheimLogOccupancy(lines, now);
  assert.deepEqual(read(summary), { players: 2, maxPlayers: null, bots: 0 });
  assert.equal(read(summary.replace("Connections 2", "Connections 0")).players, 0);
  assert.equal(read(stamp + "Chat: " + summary), null);
  assert.equal(read(summary, stamp + "Got connection SteamID 100"), null);
  assert.equal(read(summary, stamp + "Closing socket 100"), null);
  assert.equal(valheimLogOccupancy([summary], now + 60000), null);
  assert.equal(valheimLogOccupancy([summary], now - 60000), null);
  assert.equal(valheimLogOccupancy([summary], now, now - 2000), null);
});
