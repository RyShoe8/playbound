import test from "node:test";
import assert from "node:assert/strict";
import { worldMemoryError, worldRooms } from "./worldRooms.js";
import { customerResourceLimits } from "./customerResourceLimits.js";

test("private worlds reject missing capacity, including overlapping starts", () => {
  for (const [game, {memoryMiB}] of Object.entries(worldRooms)) {
    const free = () => "MemAvailable: "+((memoryMiB+1024)*1024)+" kB";
    assert.equal(customerResourceLimits(game).memoryMiB, memoryMiB);
    assert.throws(() => customerResourceLimits(game,{cpuMillis:2000,memoryMiB:256}));
    assert.equal(worldMemoryError(game,[],0,free), null);
    assert.ok(worldMemoryError(game,[],1,free));
    assert.ok(worldMemoryError(game,[{gameSlug:game}],0,free));
    assert.ok(worldMemoryError(game,[],0,()=>""));
  }
});
