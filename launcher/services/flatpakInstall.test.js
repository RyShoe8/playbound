const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const flatpak = require("./flatpakInstall");
const id = "org.example.Game";
const url = `https://dl.flathub.org/repo/appstream/${id}.flatpakref`;
function fixture(t, initial = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-flatpak-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const scopes = new Set(initial);
  const calls = [];
  const run = async (bin, args) => {
    assert.equal(bin, "flatpak"); calls.push(args);
    const scope = args.includes("--system") ? "system" : "user";
    if (args[0] === "info") {
      if (args.includes("--show-permissions")) return { stdout: "[Context]\nshared=network;ipc;\nsockets=x11;\npersistent=.srb2kart;\n[Environment]\nOTHER=1\n" };
      if (scopes.has(scope)) return { stdout: `app/${id}/x86_64/stable\n` };
      throw Object.assign(new Error("missing"), { code: 1, stderr: `error: ${id} is not installed` });
    }
    if (args[0] === "install") scopes.add("user");
    if (args[0] === "uninstall") scopes.delete("user");
    return { stdout: "" };
  };
  return { dir, calls, scopes, options: { platform: "linux", run } };
}
test("only exact official Flatpak references on Linux opt in", () => {
  assert.equal(flatpak.flatpakAppId(url, "linux"), id);
  for (const bad of [url.replace("https:", "http:"), url.replace("dl.flathub.org", "dl.flathub.org.evil.test"), url + "?x=1", url.replace(id, "--command=sh"), url.replace("//dl", "//user@dl")]) assert.equal(flatpak.flatpakAppId(bad, "linux"), null);
  assert.equal(flatpak.flatpakAppId(url, "win32"), null);
});
test("fresh install verifies completion, forwards arguments, and preserves data on removal", async t => {
  const f = fixture(t);
  const result = await flatpak.install(url, f.dir, f.options);
  assert.equal(flatpak.record(f.dir).owned, true);
  assert.match(fs.readFileSync(result.exe, "utf8"), /exec flatpak run --user org\.example\.Game "\$@"/);
  await flatpak.preflight(f.dir, f.options);
  await flatpak.uninstall(f.dir, f.options);
  assert.equal(f.scopes.size, 0);
  const removal = f.calls.find(args => args[0] === "uninstall");
  assert.deepEqual(removal, ["uninstall", "--user", "--noninteractive", "--assumeyes", "--app", id]);
});
test("existing user and system games are adopted without taking ownership", async t => {
  for (const scope of ["user", "system"]) {
    const f = fixture(t, [scope]);
    await flatpak.install(url, f.dir, f.options);
    assert.deepEqual(flatpak.record(f.dir), { version: 1, appId: id, scope, owned: false, persistent: [".srb2kart"], customSaveRoots: false });
    await flatpak.uninstall(f.dir, f.options);
    assert.ok(f.scopes.has(scope));
    assert.ok(f.calls.every(args => args[0] === "info"));
  }
});
test("reinstall retains ownership and missing/failed installs are never registered", async t => {
  const f = fixture(t);
  await flatpak.install(url, f.dir, f.options);
  await flatpak.install(url, f.dir, f.options);
  assert.equal(flatpak.record(f.dir).owned, true);
  f.scopes.clear();
  await assert.rejects(flatpak.preflight(f.dir, f.options), /removed from Flatpak/);
  const failed = fixture(t);
  await assert.rejects(flatpak.install(url, failed.dir, { ...failed.options, run: async () => { throw Object.assign(new Error("missing CLI"), { code: "ENOENT" }); } }), /Flatpak is required/);
  assert.equal(flatpak.record(failed.dir), null);
});
test("shared package remains until its last owned registration is removed", async t => {
  const f = fixture(t);
  const second = path.join(f.dir, "edition");
  await flatpak.install(url, f.dir, f.options);
  await flatpak.install(url, second, f.options);
  await flatpak.uninstall(f.dir, { ...f.options, retainedDirs: [second] });
  assert.ok(f.scopes.has("user"));
  assert.equal(flatpak.record(second).owned, true);
  await flatpak.uninstall(second, f.options);
  assert.equal(f.scopes.size, 0);
});
test("uninstall failure retains the registration and never deletes saved data", async t => {
  const f = fixture(t);
  await flatpak.install(url, f.dir, f.options);
  await assert.rejects(flatpak.uninstall(f.dir, { ...f.options, run: async (bin, args) => {
    if (args[0] === "uninstall") throw new Error("network failure");
    return f.options.run(bin, args);
  } }), /network failure/);
  assert.ok(fs.existsSync(path.join(f.dir, flatpak.WRAPPER)));
  assert.equal(flatpak.record(f.dir).owned, true);
});
test("Flatpak saves use its own persisted root, never an existing native save", () => {
  const fixes = { saves: { linux: { path: { directory: "%HOME%/.srb2kart", files: ["kartdata.dat"] }, verified: "verified source", fallbackPath: "%HOME%/native-old" } } };
  const value = { appId: id, persistent: [".srb2kart"] };
  const home = path.resolve("user-home");
  const mapped = flatpak.saveFixes(fixes, value, home);
  assert.equal(mapped.saves.linux.path.directory, path.join(home, ".var/app", id, ".srb2kart"));
  assert.deepEqual(mapped.saves.linux.path.files, ["kartdata.dat"]);
  assert.equal(mapped.saves.linux.fallbackPath, undefined);
  assert.equal(fixes.saves.linux.path.directory, "%HOME%/.srb2kart");
  assert.equal(flatpak.saveFixes(fixes, { appId: id, persistent: [] }, home).saves.linux, false);
  assert.equal(flatpak.saveFixes(fixes, { ...value, customSaveRoots: true }, home).saves.linux, false);
  assert.equal(flatpak.saveFixes({ saves: { path: "%DOCUMENTS%/Windows Saves" } }, value, home).saves.linux, false);
});
test("native wrapper forwards party arguments without shell expansion", { skip: process.platform !== "linux" }, async t => {
  const f = fixture(t);
  const result = await flatpak.install(url, f.dir, f.options);
  const bin = path.join(f.dir, "bin"); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "flatpak"), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 });
  const { execFileSync } = require("child_process");
  const output = execFileSync(result.exe, ["+connect", "host:1234", "$(touch SHOULD_NOT_EXIST)"], { encoding: "utf8", env: { ...process.env, PATH: bin + ":" + process.env.PATH } });
  assert.equal(output, `run\n--user\n${id}\n+connect\nhost:1234\n$(touch SHOULD_NOT_EXIST)\n`);
});
test("custom home permissions disable ambiguous sandbox save remapping", async t => {
  const f = fixture(t, ["user"]);
  await flatpak.install(url, f.dir, { ...f.options, run: (bin, args) => args.includes("--show-permissions")
    ? Promise.resolve({ stdout: "[Context]\nfilesystems=home;\npersistent=.srb2kart;\n" })
    : f.options.run(bin, args) });
  assert.equal(flatpak.record(f.dir).customSaveRoots, true);
});
