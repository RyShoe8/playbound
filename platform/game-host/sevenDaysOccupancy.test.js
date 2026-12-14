import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { processIdentity } from "./managedRegistry.js";
import { sevenDaysOccupancy } from "./playerQueries.js";

test("7 Days to Die reads only a fresh player sample from the current room process", { skip: process.platform !== "linux" }, async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "pb-seven-count-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const room = { communityServerId: "a".repeat(24), customerOwned: true, pid: process.pid, processIdentity: processIdentity(process.pid) };
  const dir = path.join(home, "seven-days-servers", "pb-" + room.communityServerId);
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, "occupancy");
  assert.equal(await sevenDaysOccupancy(room, home), null);
  for (const players of [0, 3]) {
    await fs.writeFile(file, process.pid + " " + players);
    assert.deepEqual(await sevenDaysOccupancy(room, home), { players, maxPlayers: null, bots: 0 });
  }
  assert.equal(await sevenDaysOccupancy({ ...room, processIdentity: "old-process" }, home), null);
  assert.equal(await sevenDaysOccupancy({ ...room, communityServerId: "b".repeat(24) }, home), null);
  for (const sample of ["bad", "1 0", process.pid + " -1", process.pid + " 1 extra"]) {
    await fs.writeFile(file, sample);
    assert.equal(await sevenDaysOccupancy(room, home), null);
  }
  await fs.writeFile(file, process.pid + " 0");
  const stale = new Date(Date.now() - 30000);
  await fs.utimes(file, stale, stale);
  assert.equal(await sevenDaysOccupancy(room, home), null);
  await fs.rename(file, file + ".old");
  await fs.symlink(file + ".old", file);
  assert.equal(await sevenDaysOccupancy(room, home), null);
});
