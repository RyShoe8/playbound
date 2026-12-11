"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { setupFor, install } = require("./nativeSetup");
const content = "#!/bin/bash\nexit 0\n";
const spec = { interpreter: "bash", sha256: createHash("sha256").update(content).digest("hex"), architectures: ["x64"], args: ["--destination", "{installDir}"], executables: ["System/game"] };
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-native-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const script = path.join(root, "installer.sh"), staging = path.join(root, "staging");
  await fs.writeFile(script, content);
  return { script, staging };
}
test("native setup rejects unsupported architectures and unsafe executable paths", () => {
  assert.equal(setupFor({ fixes: { nativeSetup: { linux: spec } } }, "darwin", "x64"), null);
  assert.throws(() => setupFor({ fixes: { nativeSetup: { linux: spec } } }, "linux", "arm64"));
  for (const bad of ["../outside", "/usr/bin/game", "System/../../game", "C:\\game"]) {
    assert.throws(() => setupFor({ fixes: { nativeSetup: { linux: { ...spec, executables: [bad] } } } }, "linux", "x64"));
  }
});
test("checksum mismatch prevents any execution", async t => {
  const f = await fixture(t);
  await assert.rejects(install({ ...spec, sha256: "0".repeat(64) }, f.script, f.staging, { run: () => assert.fail("must not execute") }), /checksum/);
});
test("publisher acceptance is explicit; cancellation never executes setup", async t => {
  const f = await fixture(t);
  const withTerms = { ...spec, termsUrl: "https://publisher.example/terms" };
  await assert.rejects(install(withTerms, f.script, f.staging), /confirmation/);
  await assert.rejects(install(withTerms, f.script, f.staging, { ask: async () => ({ response: 2 }), openExternal: async () => {}, run: () => assert.fail("must not execute") }), { code: "INSTALL_CANCELLED" });
});
test("setup registers only a completed executable inside its staging folder", async t => {
  const f = await fixture(t);
  await assert.rejects(install(spec, f.script, f.staging, { run: async () => {} }), /without a playable game/);
  const result = await install(spec, f.script, f.staging, { run: async (cmd, args) => {
    assert.equal(cmd, "/bin/bash");
    assert.deepEqual(args, [f.script, "--destination", f.staging]);
    await fs.mkdir(path.join(f.staging, "System"));
    await fs.writeFile(path.join(f.staging, "System/game"), content, { mode: 0o755 });
  } });
  assert.equal(result, "System/game");
});

test("real Linux installer cancellation stops extraction children", { skip: process.platform !== "linux" }, async t => {
  const f = await fixture(t);
  const marker = path.join(f.staging, "late-write");
  const script = '#!/bin/bash\n(sleep 1; touch late-write) &\nwait\n';
  await fs.writeFile(f.script, script);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 200);
  t.after(() => clearTimeout(timer));
  await assert.rejects(install({ ...spec, sha256: createHash("sha256").update(script).digest("hex") }, f.script, f.staging, { signal: controller.signal }), { code: "INSTALL_CANCELLED" });
  await new Promise(resolve => setTimeout(resolve, 1200));
  await assert.rejects(fs.access(marker), { code: "ENOENT" });
});
