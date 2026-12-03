"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { resolveLaunch } = require("./index");

const slug = "the-legend-of-zelda-mystery-of-solarus-dx";
const hylian = "the-legend-of-zelda-return-of-the-hylian";
test("the bundled quest launches from any working directory and keeps user arguments", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-solarus-dx-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const quest = path.join(root, "data");
  fs.mkdirSync(quest);
  fs.writeFileSync(path.join(quest, "quest.dat"), 'solarus_version = "1.6"');
  for (const binary of ["solarus-run.exe", "Solarus Launcher.app", "solarus-launcher.AppImage"]) {
    const original = { info: { dir: root }, launchPath: path.join(root, binary), args: ["-fullscreen=yes", "-suspend-unfocused=yes"] };
    const result = resolveLaunch(slug, original);
    assert.deepEqual(resolveLaunch(hylian, original).args, result.args);
    assert.equal(result.launchPath, original.launchPath);
    assert.deepEqual(result.args, ["-suspend-unfocused=no", "-fullscreen=yes", quest]);
    assert.deepEqual(resolveLaunch(slug, result).args, result.args);
    assert.deepEqual(original.args, ["-fullscreen=yes", "-suspend-unfocused=yes"]);
  }
});

test("a missing quest fails clearly instead of opening an empty engine library", () => {
  assert.throws(() => resolveLaunch(slug, { info: {}, args: [] }), { code: "SOLARUS_QUEST_MISSING" });
  assert.throws(() => resolveLaunch(hylian, { info: {}, args: [] }), { code: "SOLARUS_QUEST_MISSING" });
});
