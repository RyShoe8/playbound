"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { ensureModRuntime } = require("./managedModRuntime");
const { validateRuntime, resolveModLaunch } = require("./modLaunchConfig");
const bytes = Buffer.from("verified engine archive");
const descriptor = { url: "https://example.test/engine.dmg", archive: "dmg",
  sha256: crypto.createHash("sha256").update(bytes).digest("hex"), exeHint: "Aleph One.app" };

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-mod-runtime-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const deps = { root, platform: "darwin", arch: "arm64",
    registerDownloadHostFromUrl: url => calls.push(["host", url]),
    downloadTo: async (_url, dest) => { calls.push(["download"]); await fs.promises.writeFile(dest, bytes); },
    verifyChecksumSha256: async (file, expected) => {
      calls.push(["verify"]);
      assert.equal(crypto.createHash("sha256").update(await fs.promises.readFile(file)).digest("hex"), expected);
    },
    extractDmg: async (_archive, dest) => {
      calls.push(["extract"]);
      const bin = path.join(dest, "Aleph One", "Aleph One.app", "Contents", "MacOS");
      fs.mkdirSync(bin, { recursive: true });
      fs.writeFileSync(path.join(bin, "Aleph One"), "engine");
    },
    findExecutable: (dest, hint) => path.join(dest, "Aleph One", hint),
  };
  return { root, deps, calls };
}

test("two concurrent mods share one verified atomic install, then reuse it offline", async t => {
  const f = fixture(t);
  const [a, b] = await Promise.all([ensureModRuntime(descriptor, f.deps), ensureModRuntime(descriptor, f.deps)]);
  assert.equal(a, b);
  assert.deepEqual(f.calls.map(call => call[0]), ["host", "download", "verify", "extract"]);
  assert.equal(fs.readdirSync(f.root).length, 1);
  assert.equal(fs.readdirSync(f.root).some(name => name.startsWith(".staging-")), false);
  f.deps.downloadTo = () => { throw new Error("offline"); };
  assert.equal(await ensureModRuntime({ ...descriptor, url: "https://mirror.example.test/same.dmg" }, f.deps), a);
});

test("checksum and extraction/disk-full failures leave no promoted cache or staging leaks", async t => {
  for (const phase of ["checksum", "extract", "download"]) {
    const f = fixture(t);
    if (phase === "checksum") f.deps.downloadTo = async (_url, dest) => fs.promises.writeFile(dest, "wrong bytes");
    else if (phase === "extract") f.deps.extractDmg = async (_file, dest) => { fs.writeFileSync(path.join(dest, "partial"), "x"); throw new Error("ENOSPC"); };
    else f.deps.downloadTo = async (_url, dest) => { fs.writeFileSync(dest, "partial"); throw new Error("ENOSPC"); };
    await assert.rejects(ensureModRuntime(descriptor, f.deps));
    assert.deepEqual(fs.readdirSync(f.root), []);
  }
});

test("wrong executable, missing app binary and symlink escape are refused without base fallback", async t => {
  for (const mode of ["wrong", "missing", "escape"]) {
    const f = fixture(t);
    if (mode === "wrong") f.deps.findExecutable = dest => path.join(dest, "helper.app");
    if (mode === "missing") f.deps.extractDmg = async (_archive, dest) => fs.mkdirSync(path.join(dest, "Aleph One", "Aleph One.app"), { recursive: true });
    if (mode === "escape") f.deps.extractDmg = async (_archive, dest) => {
      fs.mkdirSync(path.join(dest, "Aleph One"));
      fs.symlinkSync(f.root, path.join(dest, "Aleph One", "Aleph One.app"), process.platform === "win32" ? "junction" : "dir");
    };
    await assert.rejects(ensureModRuntime(descriptor, f.deps));
    assert.deepEqual(fs.readdirSync(f.root), []);
  }
});

test("cache manifest traversal is rejected", async t => {
  const f = fixture(t);
  await ensureModRuntime(descriptor, f.deps);
  const cache = path.join(f.root, fs.readdirSync(f.root)[0]);
  fs.writeFileSync(path.join(cache, "runtime.json"), JSON.stringify({ sha256: descriptor.sha256, executable: "../Aleph One.app" }));
  await assert.rejects(ensureModRuntime(descriptor, f.deps), /Invalid runtime cache manifest/);
});

test("runtime metadata rejects untrusted URL shapes, traversal hints, bad hashes and OS/archive mismatch", () => {
  for (const changes of [{ url: "http://example.test/file" }, { url: "https://u:p@example.test/file" },
    { sha256: "" }, { exeHint: "../Aleph One.app" }, { exeHint: "C:\\engine.exe" }, { archive: "pkg" }]) {
    assert.throws(() => validateRuntime({ ...descriptor, ...changes }, "darwin"));
  }
  assert.throws(() => validateRuntime(descriptor, "linux"));
});

test("platform selection leaves other platforms on the base executable", t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.root, "Map"), "data");
  const info = { dir: f.root, baseGameSlug: "base", launchConfig: {
    kind: "base-game", dataPath: ".", args: ["{dataDir}"], runtimeByPlatform: { darwin: descriptor },
  } };
  assert.deepEqual(resolveModLaunch(info, "darwin").runtime, descriptor);
  assert.equal(resolveModLaunch(info, "win32").runtime, undefined);
});
