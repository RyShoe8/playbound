"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const { resolveLaunch } = require("../launchFixes");
const { saveDirFor } = require("../saveLocations");

const originalLoad = Module._load;
let core;
try {
  Module._load = function (request, parent, isMain) {
    if (request === "electron") return { app: { getPath: () => os.tmpdir() } };
    return originalLoad.call(this, request, parent, isMain);
  };
  core = require("./core");
} finally {
  Module._load = originalLoad;
}

test("YSoccer keeps local competitions when a hosted join switches the executable", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-client-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = path.join(dir, "ysoccer19_windows64");
  const native = path.join(base, "ysoccer.exe");
  const online = path.join(base, "PlayBoundOnline", "ysoccer-online.jar");
  const saves = path.join(base, "data", "saves", "competitions");
  const directory = { ancestor: "{exeDir}", marker: "ysoccer.exe", maxParents: 1, child: "data/saves/competitions" };
  const fixes = { saves: { win32: { path: { directory, files: ["savegame.json"] }, verified: "fixture" } } };
  const write = file => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "fixture");
  };
  write(native);
  write(path.join(base, "ysoccer.jar"));
  write(path.join(base, "jre", "lib", "rt.jar"));
  const host = { host: "127.0.0.1", port: 24500 };
  const launch = (launchPath, join) => resolveLaunch("ysoccer", {
    slug: "ysoccer", edSlug: "official", launchPath, info: { dir, exe: launchPath }, join, args: [],
  }, {
    ...core, fixes, platform: "win32", reportLaunchFailed() {}, persistEditionExe() {},
    loadState: () => ({}), saveState() {},
  }).launchPath;
  assert.equal(core.findYSoccerOnlineJar(dir), null);
  assert.throws(() => launch(native, host), /online client/);
  assert.equal(launch(native, null), native);
  write(online);
  assert.equal(launch(native, host), online);
  assert.equal(launch(online, null), native);
  for (const exe of [native, online]) {
    const context = { platform: "win32", installDir: dir, exeDir: path.dirname(exe), fixes };
    assert.equal(saveDirFor("ysoccer", context), saves);
    assert.equal(saveDirFor("ysoccer", { ...context, fixes: {} }), null);
  }
});
