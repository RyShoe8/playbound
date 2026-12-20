// Opt-in, isolated WSL only. Verify recovery with an idle test server.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import * as machine from "../services/selfHosted/windows.mjs";
if (process.argv[2] !== "--test-idle-instance" || !(await machine.installed()))
  throw Error("An installed pilot and explicit test flag are required.");
const linux = (args, input) =>
  execFileSync(
    "wsl.exe",
    ["-d", "PlayBound-Test-Host", "-u", "root", "--cd", "/", "--exec", ...args],
    {
      input,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 30000,
    },
  );
const pid = () => linux(["pgrep", "-u", "pbhost", "-x", "ioq3ded"]).trim();
const status = async () => (await machine.command({ action: "status" })).rooms;
const rooms = await status();
assert.equal(rooms.length, 1);
assert.equal(rooms[0].players, 0);
assert.equal(rooms[0].state, "online");
const map = rooms[0].map;
const identity = await machine.identity();
const marker = "/var/lib/playbound/27960/pilot-retention-" + randomUUID();
linux(["touch", marker]);
try {
  const op = { action: "restart", job: randomUUID(), map };
  await machine.command(op);
  const first = pid();
  await machine.command(op);
  assert.equal(pid(), first);
  await assert.rejects(machine.uninstall(), /Stop all/);
  console.log("Replay did not restart game. Running room blocked uninstall.");
  await machine.install(console.log);
  assert.equal((await status())[0].map, map);
  await machine.command({ action: "stop" });
  assert.equal((await status()).length, 0);
  await machine.uninstall();
  assert.equal(await machine.installed(), false);
  linux(["test", "-e", marker]);
  await machine.install(console.log);
  assert.equal(await machine.identity(), identity);
  assert.equal((await status()).length, 0);
  console.log(
    "Repair and uninstall/reinstall preserved test data and identity.",
  );
  // Deliberately stage a non-starting agent. The installer must restore the previous file.
  linux(
    [
      "install",
      "-m",
      "0755",
      "/dev/stdin",
      "/usr/local/bin/playbound-agent.new",
    ],
    "#!/usr/bin/python3\nraise SystemExit(1)\n",
  );
  const installer = readFileSync(
    new URL("../services/selfHosted/install.sh", import.meta.url),
    "utf8",
  ).replaceAll("\r", "");
  assert.throws(() => linux(["bash", "-se"], installer), /failed verification/);
  assert.equal((await status()).length, 0);
  console.log("Failed update rolled back.");
} finally {
  linux(["unlink", marker]);
  if (!(await machine.installed())) await machine.install(console.log);
  try {
    await status();
  } catch {
    await machine.install(console.log);
  }
  const result = await machine.command({ action: "start", map });
  assert.equal(result.rooms[0].map, map);
  console.log("Restored OpenArena on", map);
}
