"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { installAddons, safeListing } = require("./wesnothAddons");

test("add-ons are installed once, refreshed when newer, and a player's own copy is kept", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-wesnoth-"));
  try {
    const dir = path.join(root, "add-ons");
    fs.mkdirSync(path.join(root, "src", "Two_Kings"), { recursive: true });
    fs.writeFileSync(path.join(root, "src", "Two_Kings", "_main.cfg"), "one");
    const pack = () => {
      const archive = path.join(root, "a.tar.bz2");
      const files = ["-C", path.join(root, "src"), "Two_Kings"];
      if (process.platform !== "win32") return execFileSync("tar", ["-cjf", archive, ...files]);
      execFileSync("tar", ["-cf", path.join(root, "a.tar"), ...files]);
      fs.rmSync(archive, { force: true });
      execFileSync(require("7zip-bin").path7za, ["a", "-tbzip2", archive, "a.tar"], { cwd: root, windowsHide: true });
    };
    pack();
    let stamp = "Mon", downloads = 0;
    const options = {
      dir, fetchImpl: async () => ({ ok: true, headers: { get: () => stamp } }),
      download: async (_url, dest) => { downloads++; fs.copyFileSync(path.join(root, "a.tar.bz2"), dest); },
    };
    assert.deepEqual(await installAddons(["Two_Kings"], options), ["Two_Kings"]);
    assert.deepEqual(await installAddons(["Two_Kings"], options), []);
    fs.writeFileSync(path.join(root, "src", "Two_Kings", "_main.cfg"), "two");
    pack();
    stamp = "Tue";
    assert.deepEqual(await installAddons(["Two_Kings"], options), ["Two_Kings"]);
    assert.equal(fs.readFileSync(path.join(dir, "Two_Kings", "_main.cfg"), "utf8"), "two");
    fs.rmSync(path.join(dir, "Two_Kings", ".playbound-addon.json"));
    stamp = "Wed";
    assert.deepEqual(await installAddons(["Two_Kings"], options), []);
    assert.equal(downloads, 2);
    assert.deepEqual(fs.readdirSync(dir), ["Two_Kings"]);
    await assert.rejects(installAddons(["../evil"], options));
    await assert.rejects(installAddons(["Other"], options), /could not be checked/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("archives can't write outside their own folder", () => {
  assert.equal(safeListing("A", "A/\nA/_main.cfg\n"), true);
  for (const bad of ["", "B/x", "A/../../x", "/etc/passwd"]) assert.equal(safeListing("A", bad), false);
});
