/** Run: node services/main/processes.test.js */
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const test = require("node:test");
const Module = require("node:module");

const originalLoad = Module._load;
let probeImagesRunning, setLocalServerPids, tasklistPids;
try {
  Module._load = function (request, parent, isMain) {
    if (parent?.filename?.endsWith("processes.js") && (request === "electron" || request === "./core")) return {};
    return originalLoad.call(this, request, parent, isMain);
  };
  ({ probeImagesRunning, setLocalServerPids, tasklistPids } = require("./processes"));
} finally {
  Module._load = originalLoad;
}

test("reads every pid for an image from tasklist", () => {
  const out = '"DarkForcesCoop.exe","4120","Console","1","90,000 K"\r\n"DarkForcesCoop.exe","5344","Console","1","210,000 K"\r\n';
  assert.deepEqual(tasklistPids(out, "darkforcescoop.exe"), ["4120", "5344"]);
  assert.deepEqual(tasklistPids("INFO: No tasks are running.", "darkforcescoop.exe"), []);
});

test("a server PlayBound started does not count as the game running", { skip: process.platform === "win32" }, async (t) => {
  const { copyFileSync, chmodSync, mkdtempSync, rmSync } = require("node:fs");
  const { join } = require("node:path");
  const dir = mkdtempSync(join(require("node:os").tmpdir(), "pb-proc-"));
  const exe = join(dir, "pbtestcoop");
  copyFileSync("/bin/sleep", exe);
  chmodSync(exe, 0o755);
  const children = [];
  const start = () => new Promise((resolve, reject) => {
    const child = spawn(exe, ["30"]);
    children.push(child);
    child.once("spawn", () => resolve(child));
    child.once("error", reject);
  });
  t.after(() => {
    setLocalServerPids(() => []);
    children.forEach((child) => child.kill());
    rmSync(dir, { recursive: true, force: true });
  });
  const server = await start();
  assert.equal(probeImagesRunning(["pbtestcoop.exe"]).running, true);
  setLocalServerPids(() => [server.pid]);
  assert.deepEqual(probeImagesRunning(["pbtestcoop.exe"]), { running: false, certain: true });
  await start();
  assert.equal(probeImagesRunning(["pbtestcoop.exe"]).running, true);
});
