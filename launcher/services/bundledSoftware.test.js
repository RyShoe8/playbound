"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createBundledSoftware, javaMajor, msiProductCode, msiOutcome, newerVersion } = require("./bundledSoftware");
const { createManagedRetroArch, managedRetroArchRoot } = require("./ManagedRetroArch");
const { createManagedJava } = require("./ManagedJava");
const { createSteamCmdInstaller } = require("./steamCmd");
const graphics = require("./graphicsEnhancements");

const VIGEM = { DisplayName: "ViGEm Bus Driver", DisplayVersion: "1.22.0", PSChildName: "{11111111-2222-3333-4444-555555555555}" };
const NETBIRD = { DisplayName: "NetBird", DisplayVersion: "0.77.1", PSChildName: "{AAAAAAAA-2222-3333-4444-555555555555}" };

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-software-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function build(overrides = {}) {
  const calls = [];
  const missing = { installed: false, status: () => ({ installed: false }) };
  const software = createBundledSoftware({
    platform: "win32",
    java: { status: () => ({ installed: true, version: "17", javaBin: "C:\\pb\\bin\\javaw.exe" }) },
    resolveSystemJava: () => null,
    dotnet: { DOTNET_MAJOR: 10, status: () => ({ installed: false, major: 10 }), findManagedDotNetRoot: () => null },
    dosbox: missing,
    retroarch: { runtimeBinary: () => path.join(os.tmpdir(), "no-such-retroarch") },
    steamcmd: { installed: () => false },
    virtualLan: { findCli: () => "netbird.exe", bundledMsiPath: () => "C:\\pb\\netbird.msi", autoInstallNetBird: async () => { calls.push("netbird install"); return { ok: true }; } },
    probeVigem: async () => ({ ok: true }),
    ensureVigem: async (_status, opts) => { calls.push(`vigem install ${opts.confirmed}`); return { ok: true }; },
    listUninstallEntries: async () => [VIGEM, NETBIRD],
    sevenZipBinary: () => "7za.exe",
    resourcesDir: path.join(__dirname, "..", "resources"),
    runtimesDir: os.tmpdir(),
    graphics,
    openWindowsApps: async () => { calls.push("windows apps"); },
    run: async (file, args) => { calls.push([file, ...args].join(" ")); return { code: 0, output: "", error: null }; },
    ...overrides,
  });
  return { software, calls };
}
const find = (groups, id) => groups.flatMap((g) => g.items).find((item) => item.id === id);

test("every program is explained, credited and linked, on each system", async () => {
  const expected = {
    win32: ["vigem", "netbird", "java", "dotnet", "dosbox", "retroarch", "steamcmd", "dgvoodoo", "sevenzip"],
    darwin: ["netbird", "java", "dosbox", "retroarch", "sevenzip"],
    linux: ["netbird", "java", "dosbox", "retroarch", "dxvk", "flatpak", "sevenzip"],
  };
  for (const [platform, ids] of Object.entries(expected)) {
    const { software } = build({ platform, hasFlatpak: async () => true });
    const items = (await software.list()).flatMap((group) => group.items);
    assert.deepEqual(items.map((item) => item.id), ids);
    for (const item of items) {
      assert.ok(item.about && item.maker && item.license, item.id);
      assert.match(item.url, /^https:\/\//);
    }
  }
});

test("buttons match what is installed", async () => {
  const groups = await build().software.list();
  assert.deepEqual(find(groups, "vigem").actions, ["reinstall", "uninstall"]);
  assert.equal(find(groups, "vigem").version, "1.22.0");
  assert.deepEqual(find(groups, "dosbox").actions, ["install"]);
  assert.equal(find(groups, "dosbox").canCheck, false);
  assert.deepEqual(find(groups, "sevenzip").actions, []);
  const system = await build({ java: { status: () => ({ installed: false }) }, resolveSystemJava: () => "C:\\Java\\bin\\javaw.exe" }).software.list();
  assert.deepEqual(find(system, "java").actions, ["install"], "a system Java is never offered for removal");
});

test("checks run the real program and read its answer", async () => {
  const java = (output, code = 0) => build({ run: async (file, args) => {
    assert.equal(file, "C:\\pb\\bin\\java.exe");
    assert.deepEqual(args, ["-version"]);
    return { code, output };
  } }).software.perform("java", "check");
  assert.equal((await java('openjdk version "17.0.13" 2024-10-15')).ok, true);
  assert.equal((await java('java version "1.8.0_392"')).ok, false);
  assert.equal((await java("", 1)).ok, false);
  const netbird = (code, output) => build({ run: async () => ({ code, output }) }).software.perform("netbird", "check");
  assert.equal((await netbird(0, "Management: Disconnected")).ok, true);
  assert.equal((await netbird(1, "Daemon status: NeedsLogin")).ok, true);
  assert.equal((await netbird(1, "failed to connect to daemon error")).ok, false);
  assert.equal((await build().software.perform("dgvoodoo", "check")).ok, true);
  assert.equal((await build({ resourcesDir: os.tmpdir() }).software.perform("dgvoodoo", "check")).ok, false);
});

test("Windows programs are removed by product code, or in Windows' own list", async () => {
  const { software, calls } = build();
  assert.equal((await software.perform("vigem", "uninstall")).ok, true);
  assert.match(calls[0], /msiexec\.exe.*\/x \{11111111-2222-3333-4444-555555555555\} \/quiet \/norestart/);
  const unknown = build({ listUninstallEntries: async () => [{ DisplayName: "NetBird", UninstallString: "C:\\nb\\uninstall.exe" }] });
  assert.equal((await unknown.software.perform("netbird", "uninstall")).manual, true);
  assert.deepEqual(unknown.calls, ["windows apps"]);
});

test("reinstalling the driver only installs after a clean removal", async () => {
  const good = build();
  assert.equal((await good.software.perform("vigem", "reinstall")).ok, true);
  assert.equal(good.calls.at(-1), "vigem install true");
  const cancelled = build({ run: async () => ({ code: 1223, output: "" }) });
  const result = await cancelled.software.perform("vigem", "reinstall");
  assert.equal(result.cancelled, true);
  assert.deepEqual(cancelled.calls, []);
});

test("NetBird repairs the same release, installs over another, and never downgrades", async () => {
  const other = build({ run: async () => ({ code: 1605, output: "" }) });
  assert.equal((await other.software.perform("netbird", "reinstall")).ok, true);
  assert.deepEqual(other.calls, ["netbird install"]);
  const newer = build({ listUninstallEntries: async () => [{ ...NETBIRD, DisplayVersion: "99.0.0" }] });
  assert.equal((await newer.software.perform("netbird", "reinstall")).ok, false);
  assert.deepEqual(newer.calls, []);
});

test("nothing is changed while a game runs, twice at once, or on the wrong system", async () => {
  const busy = build({ busyReason: () => "Close the game first." });
  assert.equal((await busy.software.perform("vigem", "uninstall")).error, "Close the game first.");
  assert.equal((await busy.software.perform("vigem", "check")).ok, true);
  const { software } = build();
  const [, second] = await Promise.all([software.perform("vigem", "check"), software.perform("vigem", "check")]);
  assert.match(second.error, /already working/);
  assert.equal((await software.perform("dxvk", "install")).ok, false);
  assert.equal((await software.perform("sevenzip", "uninstall")).ok, false);
  assert.equal((await software.perform("constructor", "check")).ok, false);
});

test("a locked file is reported as in use", async () => {
  const { software } = build({ steamcmd: { installed: () => true, uninstall: async () => { throw Object.assign(new Error("x"), { code: "EPERM" }); } } });
  assert.match((await software.perform("steamcmd", "uninstall")).error, /still in use/);
});

test("RetroArch uninstall keeps saves and settings, and reinstall refreshes its cores", async (t) => {
  const userDataPath = temp(t);
  const app = path.join(managedRetroArchRoot(userDataPath), "current");
  const downloads = [];
  const retroarch = createManagedRetroArch({
    userDataPath,
    downloadTo: async (url) => { downloads.push(url); },
    extractArchive: async (archive, dest) => {
      const core = /([\w]+_libretro\.\w+)\.zip$/.exec(archive)?.[1];
      fs.mkdirSync(dest, { recursive: true });
      if (core) fs.writeFileSync(path.join(dest, core), "core");
      else fs.writeFileSync(retroarch.runtimeBinary(), "program");
    },
    onBeforeInstall: async () => { throw new Error("must not ask again"); },
  });
  if (process.platform === "darwin") fs.mkdirSync(path.dirname(retroarch.runtimeBinary()), { recursive: true });
  assert.equal((await retroarch.ensureRuntime({ confirmed: true })).ok, true);
  assert.equal((await retroarch.ensureCore("mgba")).ok, true);
  const home = path.dirname(retroarch.runtimeBinary());
  fs.mkdirSync(path.join(home, "saves", "fbneo"), { recursive: true });
  fs.writeFileSync(path.join(home, "saves", "fbneo", "team.fs"), "save");
  fs.writeFileSync(path.join(home, "retroarch.cfg"), "cfg");
  fs.mkdirSync(path.join(home, "assets", "config"), { recursive: true });
  fs.writeFileSync(path.join(home, "assets", "config", "icon.png"), "art");
  downloads.length = 0;
  assert.equal((await retroarch.reinstall()).ok, true);
  assert.equal(downloads.length, 2);
  await retroarch.uninstall();
  assert.equal(fs.existsSync(retroarch.runtimeBinary()), false);
  assert.deepEqual(retroarch.installedCores(), []);
  assert.equal(fs.readFileSync(path.join(home, "saves", "fbneo", "team.fs"), "utf8"), "save");
  assert.equal(fs.existsSync(path.join(home, "retroarch.cfg")), true);
  assert.equal(fs.existsSync(path.join(home, "assets")), false);
  assert.ok(fs.existsSync(app));
});

test("Java uninstall removes only PlayBound's copy and its saved paths", async (t) => {
  const userDataPath = temp(t);
  let settings = { managedJavaBinary: "x", managedJavaHome: "y", gamesDir: "keep" };
  const java = createManagedJava({ userDataPath, loadSettings: () => settings, saveSettings: (s) => { settings = s; } });
  fs.mkdirSync(path.join(java.getRoot(), "jdk-17"), { recursive: true });
  await java.uninstall();
  assert.deepEqual(settings, { gamesDir: "keep" });
  assert.deepEqual(fs.readdirSync(path.join(userDataPath, "runtimes")), []);
});

test("a failed SteamCMD reinstall leaves the working copy alone", async (t) => {
  const userDataPath = temp(t);
  const steamcmd = createSteamCmdInstaller({ userDataPath, tempPath: userDataPath, platform: "win32",
    downloadTo: async () => { throw new Error("offline"); }, extractArchive: async () => {} });
  fs.mkdirSync(path.dirname(steamcmd.binary()), { recursive: true });
  fs.writeFileSync(steamcmd.binary(), "program");
  await assert.rejects(steamcmd.ensureInstalled({ force: true, confirmed: true }), /offline/);
  assert.equal(steamcmd.installed(), true);
});

test("version and installer helpers", () => {
  assert.equal(javaMajor('java version "1.8.0_392"'), 8);
  assert.equal(javaMajor('openjdk version "21" 2023-09-19'), 21);
  assert.equal(javaMajor("nonsense"), null);
  assert.equal(newerVersion("0.78.0", "0.77.1"), true);
  assert.equal(newerVersion("0.77.1", "0.77.1"), false);
  assert.equal(msiProductCode({ PSChildName: "ViGEm Bus Driver 1.22.0", UninstallString: `"C:\\x\\setup.exe" /x ${VIGEM.PSChildName}` }), VIGEM.PSChildName);
  assert.equal(msiProductCode({ UninstallString: "C:\\nb\\uninstall.exe" }), null);
  assert.match(msiOutcome(3010, "ViGEmBus", "removing").message, /Restart/);
});
