import {test} from "node:test";
import assert from "node:assert/strict";
import {factorioOccupancy} from "./factorioConsole.js";

test("Factorio counts confirmed online players and preserves unknown occupancy", async () => {
  const room = {gameSlug:"factorio"};
  for (const players of [0, 3]) {
    const result = await factorioOccupancy(room, "/logs", async (target, cmd, dir) => {
      assert.equal(target,room);
      assert.equal(cmd,"/players online");
      assert.equal(dir,"/logs");
      return "Online players: " + players;
    });
    assert.deepEqual(result,{players,bots:0});
  }
  for (const send of [async () => "unknown",async () => {throw Error("offline");}])
    assert.equal(await factorioOccupancy(room, "/logs", send), null);
});
