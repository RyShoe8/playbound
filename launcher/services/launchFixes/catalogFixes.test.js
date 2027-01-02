"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cf = require("./catalogFixes");
const writers = require("./writers");
const MIGRATED = require("./catalogFixes.migrated.json");

const roots = {
  APPDATA: "/u/AppData/Roaming",
  LOCALAPPDATA: "/u/AppData/Local",
  DOCUMENTS: "/u/Documents",
  USERPROFILE: "/u",
  HOME: "/u",
  ProgramFiles: "/pf",
  "ProgramFiles(x86)": "/pf86",
};
const P = (...parts) => path.normalize(path.join(...parts));

test("store paths use the selected desktop and disappear after an edition override or revocation", () => {
  const game = { extraExePaths: {
    linux: ["%HOME%/GOG Games/FlatOut 2/start.sh"],
    darwin: ["{steamLibrary}/steamapps/common/Homeworld/HomeworldRemastered.app", "/Applications/HomeworldRemastered.app"],
  } };
  const paths = (fixes, platform) => cf.extraExePaths(fixes, { platform, roots, steamLibraryRoots: () => ["/volume/Steam"] });
  assert.deepEqual(paths(game, "linux"), [P("/u/GOG Games/FlatOut 2/start.sh")]);
  assert.deepEqual(paths(game, "darwin"), [
    P("/volume/Steam/steamapps/common/Homeworld/HomeworldRemastered.app"), P("/Applications/HomeworldRemastered.app"),
  ]);
  assert.deepEqual(paths(game, "win32"), []);
  assert.deepEqual(paths(cf.mergeFixes(game, { extraExePaths: { linux: [] } }), "linux"), []);
  assert.deepEqual(paths({}, "darwin"), []);
});

test("catalog keys pass the catalog wave's key rule", () => {
  const bad = [];
  (function walk(v, at) {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${at}[${i}]`));
    if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) bad.push(`${at}.${k}`);
        walk(x, `${at}.${k}`);
      }
    }
  })(Object.fromEntries(Object.entries(MIGRATED).map(([k, v]) => [k.replace(/[^a-z0-9]/g, "_").replace(/^\d/, "g"), v])), "");
  assert.deepEqual(bad, []);
});

test("tokens expand, and a path with an unknown token is dropped", () => {
  assert.deepEqual(cf.expandPath("%APPDATA%/OpenTTD", { roots }), [P("/u/AppData/Roaming/OpenTTD")]);
  assert.deepEqual(cf.expandPath("%ProgramFiles(x86)%\\7kaa\\7kaa.exe", { roots }), [P("/pf86/7kaa/7kaa.exe")]);
  assert.deepEqual(cf.expandPath("{installDir}/x", { roots }), []);
  assert.deepEqual(
    cf.expandPath("{steamLibrary}/steamapps/common/a.exe", { roots, steamLibraryRoots: () => ["/s1", "/s2"] }),
    [P("/s1/steamapps/common/a.exe"), P("/s2/steamapps/common/a.exe")]
  );
});

test("exe hints: per platform, falling back to the recipe's own hint", () => {
  const spd = MIGRATED["shattered-pixel-dungeon"];
  assert.equal(cf.exeHint(spd, "win32"), "Shattered Pixel Dungeon.exe");
  assert.equal(cf.exeHint(spd, "linux"), undefined);
  assert.equal(cf.exeHint(MIGRATED["the-dark-mod"], "darwin"), "TheDarkModx64|TheDarkMod|DarkMod");
});

test("extra exe paths match the old hard-coded lists", () => {
  const sk = cf.extraExePaths(MIGRATED["seven-kingdoms-ancient-adversaries"], { platform: "win32", roots });
  assert.deepEqual(sk, [P("/pf86/7kaa/7kaa.exe"), P("/pf/7kaa/7kaa.exe")]);
  assert.deepEqual(cf.extraExePaths(MIGRATED["seven-kingdoms-ancient-adversaries"], { platform: "linux", roots }), []);
  assert.equal(cf.extraExePaths(MIGRATED["stalker-anomaly"], { platform: "win32", roots }).length, 9);
  const ge = cf.extraExePaths(MIGRATED["goldeneye-source"], { platform: "win32", roots, steamLibraryRoots: () => ["/steam"] });
  assert.ok(ge.includes(P("/steam/steamapps/sourcemods/gesource/gesource_run.exe")));
});

test("mod folders resolve as the old per-game code did", () => {
  const none = () => false;
  const md = (slug, platform, exists = none, installDir = null) =>
    cf.modsDir(MIGRATED[slug], { platform, roots, installDir }, exists);
  assert.equal(md("mindustry", "win32"), P("/u/AppData/Roaming/Mindustry"));
  assert.equal(md("0ad", "win32"), P("/u/Documents/My Games/0ad"));
  assert.equal(md("0ad", "darwin"), P("/u/AppData/Roaming/0ad/mods"));
  assert.equal(md("luanti", "win32"), P("/u/AppData/Roaming/Minetest"), "neither exists: Minetest, as before");
  assert.equal(md("luanti", "win32", (p) => p.endsWith("Luanti")), P("/u/AppData/Roaming/Luanti"));
  assert.equal(md("battle-for-wesnoth", "win32"), P("/u/AppData/Roaming/Wesnoth1.18/data/add-ons"));
  assert.equal(
    md("battle-for-wesnoth", "win32", (p) => p.includes("Documents")),
    P("/u/Documents/My Games/Wesnoth1.18/data/add-ons")
  );
  assert.equal(md("zero-k", "win32"), P("/u/AppData/Roaming/Zero-K"));
  assert.equal(md("zero-k", "win32", (p) => p.endsWith("spring")), P("/u/AppData/Roaming/spring"));
  assert.equal(md("zero-k", "win32", (p) => p === P("/games/zk"), "/games/zk"), P("/games/zk"));
  assert.equal(cf.modsDir({}, { platform: "win32", roots }), null);
});

test("args: Solarus suspend flag replaced and put first", () => {
  const out = cf.applyArgs(MIGRATED["the-legend-of-zelda-book-of-mudora"], ["a", "-suspend-unfocused=yes"], { platform: "win32" });
  assert.deepEqual(out, ["-suspend-unfocused=no", "a"]);
});

test("env and window fixes respect platform filters", () => {
  assert.deepEqual(cf.envFor(MIGRATED["tmnt-rescue-palooza"], { platform: "win32" }), { __COMPAT_LAYER: "HighDpiAware" });
  assert.equal(cf.envFor(MIGRATED["tmnt-rescue-palooza"], { platform: "linux" }), null);
  assert.deepEqual(cf.windowFixes(MIGRATED["castlevania-revamped"]).resize, { processName: "Castlevania ReVamped", width: 1280, height: 720 });
  assert.deepEqual(cf.windowFixes(MIGRATED["pokemon-dawn-of-darkness"]).maximize.titles, ["Pokemon Online", "PDoDLauncher"]);
  assert.equal(cf.uninstallSettleMs(MIGRATED["seven-kingdoms-ancient-adversaries"]), 4000);
  assert.equal(cf.uninstallSettleMs(null), 1500);
});

test("preferExe honours edition and platform filters", () => {
  const h = (platform) => ({
    platform,
    findNamedPortableExe: (_d, n) => (n === "Shattered Pixel Dungeon.exe" ? "/s/Shattered Pixel Dungeon.exe" : null),
    findExecutable: () => null,
    persistEditionExe: () => {},
  });
  const state = { slug: "shattered-pixel-dungeon", launchPath: "/s/game.jar", args: [], info: { dir: "/s" }, edSlug: "official" };
  const spd = MIGRATED["shattered-pixel-dungeon"];
  assert.equal(cf.resolvePreferredExe(spd, state, h("win32")).launchPath, "/s/Shattered Pixel Dungeon.exe");
  assert.equal(cf.resolvePreferredExe(spd, state, h("linux")).launchPath, "/s/game.jar");
  assert.equal(cf.resolvePreferredExe(spd, { ...state, edSlug: "other" }, h("win32")).launchPath, "/s/game.jar");
});

test("edition fixes override the game's key by key", () => {
  assert.deepEqual(cf.mergeFixes({ exeHint: "a", env: [1] }, { exeHint: "b" }), { exeHint: "b", env: [1] });
  assert.equal(cf.mergeFixes(null, undefined), null);
});

test("json-merge writer: HoloCure fullscreen, buttons only on a new file", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "holo-"));
  const rule = MIGRATED.holocure.configs[0];
  const ctx = { slug: "holocure", platform: "win32", info: {}, roots: { ...roots, LOCALAPPDATA: dir } };
  await writers.get("json-merge")(rule, ctx);
  const file = path.join(dir, "HoloCure", "settings.json");
  const first = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(first.fullscreen, true);
  assert.equal(first.controllerButtons.length, 7);
  fs.writeFileSync(file, JSON.stringify({ fullscreen: false, volume: 3 }));
  await writers.get("json-merge")(rule, ctx);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { fullscreen: true, volume: 3 });
});

test("json-merge preserves malformed or non-object player settings", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-settings-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "settings.json");
  for (const body of ['{"volume":', '[]', 'null']) {
    fs.writeFileSync(file, body);
    await assert.rejects(writers.get("json-merge")({ path: file, params: { set: { fullscreen: true } } }, { info: {} }), /Cannot merge existing settings/);
    assert.equal(fs.readFileSync(file, "utf8"), body);
  }
});

test("openbor-pak-replace writer: TMNT boot scene replaced once", async () => {
  const pak = require("../openborPak");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tmntpak-"));
  fs.mkdirSync(path.join(dir, "Paks"));
  const calls = [];
  const orig = pak.replacePackFile;
  pak.replacePackFile = (buf, file, content) => {
    calls.push([file, content.toString("latin1")]);
    return { changed: calls.length === 1 };
  };
  try {
    fs.writeFileSync(path.join(dir, "Paks", "TMNT_RP_1_1_5.pak"), "pak");
    const rule = MIGRATED["tmnt-rescue-palooza"].configs[0];
    await writers.get("openbor-pak-replace")(rule, { slug: "tmnt", platform: "win32", info: { dir } });
    assert.equal(calls[0][0], "data/scenes/logo.txt");
    assert.match(calls[0][1], /openbor_warning\.gif/);
  } finally {
    pak.replacePackFile = orig;
  }
});

test("startScript: only a plain .vbs beside the program, on Windows", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "start-script-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const mine = path.join(dir, "mine");
  const other = path.join(dir, "other");
  fs.mkdirSync(mine);
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(mine, "launch_coop.vbs"), "");
  const fixes = { startScript: "launch_coop.vbs" };
  const exe = path.join(mine, "openmohaa.exe");
  const otherExe = path.join(other, "openmohaa.exe");
  assert.equal(cf.startScriptBeside(fixes, exe, "win32"), path.join(mine, "launch_coop.vbs"));
  assert.equal(cf.startScriptBeside(fixes, otherExe, "win32"), null);
  assert.equal(cf.startScriptBeside(fixes, exe, "linux"), null);
  assert.equal(cf.hasRequiredStartScript(fixes, exe, "win32"), true);
  assert.equal(cf.hasRequiredStartScript(fixes, otherExe, "win32"), false);
  assert.equal(cf.hasRequiredStartScript({}, otherExe, "win32"), true);
  for (const bad of ["../launch_coop.vbs", "a\\b.vbs", "x.bat", "", null, 3]) assert.equal(cf.startScript({ startScript: bad }, "win32"), null);
});

test("installWaitMs: whole minutes within four hours, else the default", () => {
  assert.equal(cf.installWaitMs({ installWaitMinutes: 180 }, 600_000), 10_800_000);
  for (const bad of [0, -5, 241, 1.5, "x", undefined]) assert.equal(cf.installWaitMs({ installWaitMinutes: bad }, 600_000), 600_000);
});
