// node tools/ddnetSmoke.mjs /path/to/DDNet-Server /path/to/data
// Requires a trusted server package containing dm1. Never registers publicly.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, mkdir, mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { queryRoomOccupancy } from "../playerQueries.js";

const [, , binary, assets] = process.argv;
if (!binary || !assets) throw new Error("Provide a DDNet server executable and data folder");
const exe = await realpath(binary);
const data = await realpath(assets);
if (/[\r\n]/.test(data)) throw new Error("Invalid storage path");
await access(path.join(data, "maps", "dm1.map"));

async function check(root, slots) {
  const cwd = path.join(root, String(slots));
  const home = path.join(root, "home");
  await mkdir(cwd);
  await mkdir(home, { recursive: true });
  await writeFile(path.join(cwd, "storage.cfg"), "add_path $CURRENTDIR\nadd_path " + data + "\n", { flag: "wx" });
  const port = 28462;
  const room = { gameSlug: "ddnet", port };
  const child = spawn(exe, [
    `sv_register 0; bindaddr 127.0.0.1; sv_port ${port}; sv_max_clients ${slots}; sv_name PlayBound; sv_map dm1`,
  ], {
    cwd, windowsHide: true, stdio: "ignore",
    env: { ...process.env, APPDATA: home, LOCALAPPDATA: home, HOME: home, XDG_DATA_HOME: home, XDG_CONFIG_HOME: home },
  });
  const closed = once(child, "close").then(() => new Error("Server exited"), error => error);
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      await delay(400);
      const reply = await Promise.race([closed, queryRoomOccupancy(room)]);
      if (reply instanceof Error) throw reply;
      if (!reply) continue;
      assert.deepEqual(reply, { players: 0, maxPlayers: slots });
      await access(path.join(cwd, "ddnet-server.sqlite"));
      return;
    }
    throw new Error("DDNet did not answer on loopback");
  } finally {
    child.kill();
    const force = setTimeout(() => child.kill("SIGKILL"), 5000);
    await closed;
    clearTimeout(force);
    assert.deepEqual(await readdir(home), []);
  }
}

const root = await mkdtemp(path.join(tmpdir(), "playbound-ddnet-"));
try {
  for (const slots of [6, 32, 64]) {
    await check(root, slots);
    console.log(`DDNet passed with ${slots} slots and isolated storage`);
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
