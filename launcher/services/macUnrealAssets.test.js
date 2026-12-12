"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { install, setupFor } = require("./macUnrealAssets");
const digest = value => createHash("sha256").update(value).digest("hex");
const spec = { appName: "Native Game.app", binaryName: "Game", appSha256: digest("app"), dataUrl: "https://publisher.example/data.iso", dataSha256: digest("data"), termsUrl: "https://publisher.example/terms" };
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb mac test "));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const staging = path.join(root, "staging"), app = path.join(root, "app.dmg");
  await fs.mkdir(staging); await fs.writeFile(app, "app");
  const calls = [];
  const options = {
    ask: async () => ({ response: 0 }), openExternal: async () => {},
    download: async (_, file) => fs.writeFile(file, "data"),
    extractApp: async (_, target) => {
      const dir = path.join(target, spec.appName, "Contents/MacOS"); await fs.mkdir(dir, { recursive: true });
      for (const name of ["Game", "UCC"]) await fs.writeFile(path.join(dir, name), "binary", { mode: 0o755 });
    },
    run: async (command, args) => {
      calls.push({ command, args });
      if (args[0] === "attach") {
        const mount = args.at(-1);
        for (const name of ["Maps", "Music", "Textures", "Sounds"]) await fs.mkdir(path.join(mount, name));
        await fs.writeFile(path.join(mount, "Maps/Test.unr.uz"), "compressed");
        await fs.writeFile(path.join(mount, "Textures/LadderFonts.utx"), "old font");
      } else if (args[0] === "decompress") {
        assert.equal(await fs.realpath(args[2].slice("-sethomedir=".length)), await fs.realpath(path.join(staging, "GameData/System")));
        await fs.writeFile(path.join(staging, "GameData/System/Test.unr"), "map");
      }
    }
  };
  return { root, staging, app, options, calls };
}
test("native asset recipe is Mac-only and rejects traversal", () => {
  assert.equal(setupFor({ fixes: { macUnrealAssets: spec } }, "linux"), null);
  assert.deepEqual(setupFor({ fixes: { macUnrealAssets: spec } }, "darwin"), spec);
  assert.throws(() => setupFor({ fixes: { macUnrealAssets: { ...spec, appName: "../Other.app" } } }, "darwin"));
});
test("terms cancellation and corrupted downloads never mount or execute content", async t => {
  const f = await fixture(t);
  await assert.rejects(install(spec, f.app, f.staging, { ...f.options, ask: async () => ({ response: 2 }) }), { code: "INSTALL_CANCELLED" });
  await assert.rejects(install({ ...spec, appSha256: "0".repeat(64) }, f.app, f.staging, f.options), /checksum/);
  assert.equal(f.calls.length, 0);
});
test("two-stage setup decompresses maps, removes conflicting fonts and preserves managed settings", async t => {
  const f = await fixture(t), existingDir = path.join(f.root, "old");
  await fs.mkdir(path.join(existingDir, "GameData/System"), { recursive: true });
  await fs.writeFile(path.join(existingDir, "GameData/System/User.ini"), "player settings");
  assert.equal(await install(spec, f.app, f.staging, { ...f.options, existingDir }), "play.command");
  assert.equal(await fs.readFile(path.join(f.staging, "GameData/System/User.ini"), "utf8"), "player settings");
  assert.equal(await fs.readFile(path.join(existingDir, "GameData/System/User.ini"), "utf8"), "player settings");
  await assert.rejects(fs.access(path.join(f.staging, "GameData/Textures/LadderFonts.utx")));
  assert.equal(await fs.readFile(path.join(f.staging, "GameData/Maps/Test.unr"), "utf8"), "map");
  assert.ok((await fs.readFile(path.join(f.staging, "play.command"), "utf8")).includes('GameData/System'));
  assert.ok(f.calls.some(call => call.args[0] === "detach"));
});
test("missing decompressor output fails rather than marking setup installed", async t => {
  const f = await fixture(t);
  await assert.rejects(install(spec, f.app, f.staging, { ...f.options, run: async (cmd, args) => { if (args[0] !== "decompress") return f.options.run(cmd, args); } }));
  await assert.rejects(fs.access(path.join(f.staging, "play.command")));
});
test("bad original image checksum and cancelled download never mount data", async t => {
  const f = await fixture(t);
  await assert.rejects(install({ ...spec, dataSha256: "0".repeat(64) }, f.app, f.staging, f.options), /checksum/);
  assert.equal(f.calls.length, 0);
  const controller = new AbortController();
  await assert.rejects(install(spec, f.app, f.staging, { ...f.options, signal: controller.signal, download: async (...args) => { await f.options.download(...args); controller.abort(); } }), { code: "INSTALL_CANCELLED" });
  assert.equal(f.calls.length, 0);
});
test("linked previous data cannot redirect preservation outside the old install", async t => {
  const f = await fixture(t), existingDir = path.join(f.root, "old"), unrelated = path.join(f.root, "unrelated");
  await fs.mkdir(existingDir); await fs.mkdir(unrelated);
  await fs.writeFile(path.join(unrelated, "keep.txt"), "keep");
  await fs.symlink(unrelated, path.join(existingDir, "GameData"), "junction");
  await assert.rejects(install(spec, f.app, f.staging, { ...f.options, existingDir }), /linked game-data/);
  assert.equal(await fs.readFile(path.join(unrelated, "keep.txt"), "utf8"), "keep");
  await assert.rejects(fs.access(path.join(f.staging, "play.command")));
});
