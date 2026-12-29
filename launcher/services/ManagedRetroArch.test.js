const assert = require("assert");
const test = require("node:test");
const files = require("node:fs/promises");
const path = require("path");
const os = require("os");
const { randomUUID } = require("crypto");
const { managedRetroArchRoot, runtimeBinary, coreBinary, createManagedRetroArch } = require("./ManagedRetroArch");

test("Linux portable homes survive removal, including a nested AppImage archive", async t => {
  const tmp = await files.mkdtemp(path.join(os.tmpdir(), "pb-retroarch-"));
  t.after(() => files.rm(tmp, { recursive:true, force:true }));
  const ra = createManagedRetroArch({ userDataPath: tmp });
  const folder = path.join(ra.root(), "current", "RetroArch-Linux-x86_64");
  const image = path.join(folder, "RetroArch-Linux-x86_64.AppImage");
  const saves = path.join(image + ".home", ".config", "retroarch", "saves");
  await files.mkdir(saves, {recursive:true});
  await files.writeFile(path.join(saves, "example.srm"), "save");
  await files.writeFile(image, "binary");
  assert.equal(runtimeBinary(ra.root(), "linux"), image);
  await ra.uninstall();
  await assert.rejects(files.stat(image), {code:"ENOENT"});
  assert.equal(await files.readFile(path.join(saves, "example.srm"), "utf8"), "save");
});

test("missing runtime does not count as installed just because a core remains", async t => {
  const tmp = await files.mkdtemp(path.join(os.tmpdir(), "pb-retroarch-"));
  t.after(() => files.rm(tmp, {recursive:true, force:true}));
  let prompts = 0;
  const ra = createManagedRetroArch({userDataPath:tmp, onBeforeInstall: async () => { prompts++; return false; }});
  const file = ra.coreBinary("mrboom");
  await files.mkdir(path.dirname(file), {recursive:true});
  await files.writeFile(file, "stub");
  for (let i=0; i<2; i++) assert.equal((await ra.ensureCore("mrboom")).ok, false);
  assert.equal(prompts, 2);
});
const root = managedRetroArchRoot("C:\\PlayBoundData");
assert.equal(root, path.join("C:\\PlayBoundData", "runtimes", "retroarch"));
assert.equal(runtimeBinary(root, "win32"), path.join(root, "current", "retroarch.exe"));
assert.equal(coreBinary(root, "puae", "win32"), path.join(root, "current", "cores", "puae_libretro.dll"));
for (const [platform, ext] of [["win32", "dll"], ["linux", "so"], ["darwin", "dylib"]]) {
  assert.equal(coreBinary(root, "mrboom", platform), path.join(root, "current", "cores", "mrboom_libretro." + ext));
}
assert.equal(coreBinary(root, "unknown"), null);
const declined = createManagedRetroArch({
  userDataPath: path.join(os.tmpdir(), `playbound-retroarch-${randomUUID()}`),
  onBeforeInstall: async () => false,
  downloadTo: async () => { throw new Error("download must not start after cancellation"); },
});
declined.ensureRuntime().then((result) => {
  assert.equal(result.ok, false);
  assert.match(result.error, /cancelled/);
  console.log("ManagedRetroArch tests passed");
}).catch((error) => { process.exitCode = 1; throw error; });
