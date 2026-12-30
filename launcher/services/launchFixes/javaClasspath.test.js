"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { mediaRecipe, prepare, distribution } = require("./javaClasspath");
const { needsBase } = require("../editionGate");
const { refreshEditionFixes } = require("./refresh");

async function fixture(t, platform = "win32") {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "pb java ")));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const home = path.join(root, "jdk25", platform === "darwin" ? "Contents/Home" : "");
  await fs.mkdir(path.join(home, "bin"), { recursive: true });
  await fs.mkdir(path.join(root, "libs"));
  const bin = path.join(home, "bin", platform === "win32" ? "javaw.exe" : "java");
  await fs.writeFile(bin, "fixture", { mode: 0o755 });
  await fs.writeFile(path.join(home, "release"), 'JAVA_VERSION="25.0.1"');
  const jar = "game.jar", exe = path.join(root, jar);
  await fs.writeFile(exe, "archive");
  await fs.writeFile(path.join(root, "libs/lib.jar"), "native lib");
  await fs.writeFile(path.join(root, "updater.jar"), "other jar");
  const script = path.join(root, platform === "win32" ? "launch.bat" : "launch");
  const classpath = ["libs/lib.jar", jar].join(platform === "win32" ? ";" : ":");
  await fs.writeFile(script, 'ignored -cp "' + classpath + '" arbitrary.command && somethingElse');
  const digest = (await distribution(root, jar, platform)).digest;
  const rule = { javaMajor: 25, jar, originalMedia: true, targets: [
    { platform, arch: "x64", digest, mainClass: "game.Main", firstThread: true, joml: true },
  ] };
  return { root, script, exe, home, rule, classpath, bin };
}

for (const platform of ["linux", "darwin", "win32"]) {
  test("uses the reviewed Java classpath on " + platform + " and keeps user settings", async t => {
    const f = await fixture(t, platform);
    const settings = path.join(f.root, "launch.conf");
    await fs.writeFile(settings, "GPU_PREFERENCE=1\nsomeOtherSetting=true");
    const spec = await prepare(f.exe, f.rule, platform, "x64");
    assert.equal(spec.bin, f.bin);
    assert.equal(spec.args.includes("-XstartOnFirstThread"), platform === "darwin");
    assert.deepEqual(spec.args.slice(spec.args.indexOf("-cp"), spec.args.indexOf("-cp") + 3),
      ["-cp", f.classpath, "game.Main"]);
    assert.doesNotMatch(spec.args.join(" "), /ignored|somethingElse|arbitrary|updater/);
    if (platform === "linux") assert.equal(spec.env.DRI_PRIME, "1");
    assert.equal(await fs.readFile(settings, "utf8"), "GPU_PREFERENCE=1\nsomeOtherSetting=true");
    await assert.rejects(prepare(f.exe, f.rule, platform, "arm64"), /platform/);
    await fs.writeFile(path.join(f.home, "release"), 'JAVA_VERSION="21.0.1"');
    await assert.rejects(prepare(f.exe, f.rule, platform, "x64"), /first launch/);
  });
}

test("refuses changed code, traversal, extra instructions and the wrong executable", async t => {
  const f = await fixture(t);
  const check = () => prepare(f.exe, f.rule, "win32", "x64");
  await assert.rejects(prepare(path.join(f.root,"updater.jar"), f.rule, "win32","x64"), /game folder/);
  await fs.writeFile(path.join(f.root, "libs/lib.jar"), "different");
  await assert.rejects(check(), /changed/);
  for (const cp of ["../file.jar", "libs/../other.jar", "libs/a.jar;game.jar", "libs/*.jar", "lib/extra.jar"]) {
    await fs.writeFile(f.script, ' -cp "game.jar;' + cp + '"');
    await assert.rejects(check(), /classpath/);
  }
  await fs.writeFile(f.script, ' -cp "game.jar" -cp "game.jar"');
  await assert.rejects(check(), /identify/);
});

test("only an external original-media installer can replace an installed PC prerequisite", async t => {
  const { rule } = await fixture(t);
  const installer = { fixes: { javaClasspath: rule } };
  const ed = { editionSlug: "port", requiresBaseGame: true, installMethod: "external_installer",
    installConfig: { external_installer: { url: "https://publisher.test/" }, playbound_installer: installer } };
  assert.equal(needsBase(ed), false);
  assert.equal(needsBase({ ...ed, installMethod: "playbound_installer" }), true);
  assert.equal(needsBase({ ...ed, installConfig: { ...ed.installConfig,
    playbound_installer: { ...installer, requiresBaseDir: true } } }), true);
  assert.equal(mediaRecipe({ ...ed, installConfig: { playbound_installer: installer } }), null);
  const refresh = (cachedEditionFixes, loadEdition) => refreshEditionFixes({
    gameFixes: { requiresSteam: false }, cachedEditionFixes, editionSlug: "port", loadEdition,
  });
  const installed = await refresh(null, async () => ed);
  const offline = async () => { throw Error("offline"); };
  assert.deepEqual((await refresh(installed.editionFixes, offline)).fixes.javaClasspath, rule);
  const removed = await refresh(installed.editionFixes, async () => ({ installConfig: {} }));
  assert.deepEqual((await refresh(removed.editionFixes, offline)).fixes, { requiresSteam: false });
});
