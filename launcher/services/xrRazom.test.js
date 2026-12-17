"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { install, page, filename, sha256 } = require("./xrRazom");
const { resolveModdbDownload } = require("./moddbDownload");

test("only standalone Anomaly can satisfy the prerequisite", () => {
  const { standalone } = require("./xrRazom");
  const official = { dir: "base" };
  assert.equal(standalone({ editionSlug: "gamma", dir: "gamma" }), null);
  assert.equal(standalone({ editionSlug: "xrrazom-slim", editions: { official } }), official);
  assert.equal(standalone(official), official);
  assert.equal(standalone(undefined), null);
});

test("Slim follows an add-on start link and a download mirror", async () => {
  const start = "https://www.moddb.com/addons/start/314090";
  const result = await resolveModdbDownload(page, async url => {
    if (url === page) return { ok: true, text: async () =>
      '<h5>Filename</h5><span class="summary">' + filename + '</span><a href="/addons/start/314090">' };
    assert.equal(url, start);
    return { ok: true, text: async () => '<a href="/downloads/mirror/314090/136/abc">' };
  }, async (url, from) => {
    assert.equal(from, start);
    assert.equal(url, "https://www.moddb.com/downloads/mirror/314090/136/abc");
    return "https://test.dl.dbolical.com/slim.zip";
  });
  assert.equal(result.filename, filename);
});

test("stages both layers, keeps local co-op saves and leaves the base untouched", async t => {
  const base = await fs.mkdtemp(path.join(require("node:os").tmpdir(), "pb-anomaly-"));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const dir = path.join(base, "xrrazom-slim");
  async function put(root, file, value = "fixture") {
    const p = path.join(root, file);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, value);
  }
  const read = (root, file) => fs.readFile(path.join(root, file), "utf8");
  const real = process.env.PB_XRRAZOM_TEST_ZIP;
  const io = {
    resolve: async () => ({ filename }), progress() {},
    download: async (_, zip) => real ? fs.copyFile(real, zip) : fs.writeFile(zip, "zip"),
    verify: async (zip, expected) => {
      assert.equal(expected, sha256);
      if (real) assert.equal(require("node:crypto").createHash("sha256").update(await fs.readFile(zip)).digest("hex"), expected);
    },
    extract: async (zip, root) => {
      if (real) {
        await fs.mkdir(root);
        require("node:child_process").execFileSync("tar", ["-xf", zip, "-C", root]);
        return;
      }
      await put(root, "Anomaly/bin/AnomalyDX11.exe", "modified");
      await put(root, "Anomaly/gamedata/configs/mod_script_dxml.ltx");
      await put(root, "gamedata/configs/mod_system_xrr_map_marks.ltx");
      await put(root, "xrRazom-release.txt");
    },
    promote: async (stage, dest) => {
      await fs.rename(dest, dest + ".old");
      await fs.rename(stage, dest);
    },
  };
  await assert.rejects(install(null, dir, io), /1.5.3/);
  for (const file of ["AnomalyLauncher.exe", "fsgame.ltx", "bin/AnomalyDX11.exe", "db/data.db", "appdata/private", "gamma/file"])
    await put(base, file);
  await put(dir, "appdata/savedgames/session.scop");
  await assert.rejects(install(base, dir, { ...io, verify: async () => { throw Error("checksum"); } }), /checksum/);
  assert.equal(await read(dir, "appdata/savedgames/session.scop"), "fixture");
  const installed = await install(base, dir, io);
  assert.equal(installed.exe, path.join(dir, "AnomalyLauncher.exe"));
  assert.equal(await read(base, "bin/AnomalyDX11.exe"), "fixture");
  assert.notEqual(await read(dir, "bin/AnomalyDX11.exe"), "fixture");
  assert.equal(await read(dir, "appdata/savedgames/session.scop"), "fixture");
  for (const file of ["gamedata/configs/mod_script_dxml.ltx", "gamedata/configs/mod_system_xrr_map_marks.ltx", "db/data.db"])
    assert.ok((await fs.stat(path.join(dir, file))).size);
  for (const file of ["appdata/private", "gamma", "Anomaly", "fomod", "xrrazom-slim"])
    await assert.rejects(fs.access(path.join(dir, file)), { code: "ENOENT" });
  assert.ok(!(await fs.readdir(base)).some(name => name.startsWith("xrrazom-slim-install-")));
});
