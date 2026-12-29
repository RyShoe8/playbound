/**
 * Which executable a package's install resolves to.
 *
 * Streets of Rage Remake ships SorR.exe — the game — beside SorMaker.exe, its
 * level editor. findExecutable ranked every .exe equally and broke ties on
 * size; these two are byte-for-byte the same size, so the tie fell through to
 * directory order and SorMaker won. Play opened the editor, which then told the
 * player to unlock it. The recipe had named SorR.exe in knownExePaths all
 * along; nothing consulted it at install time.
 *
 * These run the shipped main.js logic against real files on disk rather than a
 * reimplementation, because the bug was in the ranking itself.
 *
 * Run: node services/exePick.test.js
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

/**
 * findExecutable and exeHintFor live in main.js, which cannot be required — it
 * boots Electron. Extract just those two declarations and evaluate them with
 * the handful of globals they touch.
 */
function loadPicker(platform = "win32") {
  const src = require("./testing-mainSource").readMainSource();

  const grab = (name) => {
    const start = src.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `${name} not found in main.js`);
    let depth = 0;
    let i = src.indexOf("{", start);
    const open = i;
    for (; i < src.length; i++) {
      if (src[i] === "{") depth += 1;
      else if (src[i] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    assert.ok(i > open, `${name} braces did not balance`);
    return src.slice(start, i + 1);
  };

  const { isUninstallerExe, isInstallerExe, normalizeExeHint } = require("./exeCandidates.js");
  const { isUnknownHorizonsSlug } = require("./unknownHorizonsLaunch.js");
  const { isRetroImage } = require("./ManagedRetroArch.js");
  const factory = new Function(
    "fs",
    "path",
    "process",
    "expandWinPath",
    "preferRunnableExecutable",
    "isUninstallerExe",
    "isInstallerExe",
    "isUnknownHorizonsSlug",
    "isRetroImage",
    "catalogFixes",
    "fixesForEntry",
    "normalizeExeHint",
    "entryExeHint",
    `${grab("knownExecutablePathsFor")}
     ${grab("findExecutable")}
     ${grab("exeHintFor")}
     ${grab("preferRunnableCandidate")}
     return { findExecutable, exeHintFor };`
  );

  return factory(
    fs,
    path,
    { platform, env: {} },
    (p) => p,
    // The real one reads PE headers; here every candidate is runnable, so the
    // rank-then-size order is what is under test.
    (paths) => paths[0],
    isUninstallerExe,
    isInstallerExe,
    isUnknownHorizonsSlug,
    isRetroImage,
    require("./launchFixes/catalogFixes"),
    // The catalog's fixes, as migrated out of main.js.
    (entry) => require("./launchFixes/catalogFixes.migrated.json")[entry?.slug] || null,
    normalizeExeHint,
    (entry) => normalizeExeHint(entry?.exeHint)
  );
}

const { findExecutable, exeHintFor } = loadPicker();

/** A throwaway install directory with the given files, largest listed first. */
function makeInstall(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-exepick-"));
  for (const [name, size] of Object.entries(files)) {
    const full = path.join(dir, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    const fd = fs.openSync(full, "w");
    fs.ftruncateSync(fd, size);
    fs.closeSync(fd);
  }
  return dir;
}

test("knownExePaths becomes the hint when a recipe has no exeHint", () => {
  assert.equal(exeHintFor({ knownExePaths: ["SorR.exe"] }), "SorR.exe");
  assert.equal(exeHintFor({ exeHint: "Game", knownExePaths: ["Other.exe"] }), "Game");
  assert.equal(exeHintFor({}), undefined);
  assert.equal(exeHintFor({ knownExePaths: [] }), undefined);
});

test("multiple knownExePaths all become alternatives", () => {
  const hint = exeHintFor({ knownExePaths: ["bin\\\\Game.exe", "Game64.exe"] });
  assert.equal(hint, "Game.exe|Game64.exe");
});

test("cross-platform hints keep the file name for each platform", () => {
  const hint = exeHintFor({ knownExePaths: ["C:\\Games\\example.exe", "/Applications/Example.app", "bin/example"] });
  assert.equal(hint, "example.exe|Example.app|example");
});

test("Shattered Pixel Dungeon picks its root Windows launcher over dependency JARs", () => {
  // The official v4.0.0 Windows ZIP places the native launcher at root and
  // dependencies under app/. The old broad hint matched shatteredNews.jar;
  // JARs outrank EXEs in the fallback picker, so this must use the exact hint.
  const dir = makeInstall({
    "Shattered Pixel Dungeon.exe": 439_296,
    "app/shatteredNews-4.0.0.jar": 5_441,
    "app/desktop-4.0.0.jar": 54_234_664,
  });
  try {
    const staleCatalog = { slug: "shattered-pixel-dungeon", exeHint: "ShatteredPD|Shattered" };
    assert.equal(exeHintFor(staleCatalog), "Shattered Pixel Dungeon.exe");
    assert.equal(path.basename(findExecutable(dir, exeHintFor(staleCatalog))), "Shattered Pixel Dungeon.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a Neo Geo .neo cartridge is selected as the launch target", () => {
  const dir = makeInstall({ "SkyLance.neo": 17_567_744, "neogeo.zip": 21_550 });
  try {
    assert.equal(path.basename(findExecutable(dir, "SkyLance.neo")), "SkyLance.neo");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an Amiga floppy image is selected as the launch target", () => {
  const dir = makeInstall({ "1942_release_v1.0.2.adf": 901_120 });
  try {
    assert.equal(path.basename(findExecutable(dir, null)), "1942_release_v1.0.2.adf");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Streets of Rage Remake launches the game, not the level editor", () => {
  /*
   * The real sizes, read off an install: both stubs are exactly 14,336 bytes,
   * because each is a small Bennu loader beside its own .dat — SorR.dat is
   * 253MB, SorMaker.dat is 4.7MB. So size could never separate them and the
   * tie fell through to directory order, where SorMaker sorts first. An
   * earlier version of this test used 9MB against 4MB and passed for the wrong
   * reason.
   */
  const dir = makeInstall({ "SorMaker.exe": 14_336, "SorR.exe": 14_336 });
  try {
    const picked = findExecutable(dir, exeHintFor({ knownExePaths: ["SorR.exe"] }));
    assert.equal(path.basename(picked), "SorR.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an editor loses to a game even with no hint at all", () => {
  const dir = makeInstall({ "SorMaker.exe": 14_336, "SorR.exe": 14_336 });
  try {
    // This is the case a recipe with neither field would hit.
    assert.equal(path.basename(findExecutable(dir, undefined)), "SorR.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a tool still launches when it is the only executable", () => {
  // Demoted, never excluded — a package that ships only an editor must not
  // become unlaunchable.
  const dir = makeInstall({ "LevelEditor.exe": 2_000_000 });
  try {
    assert.equal(path.basename(findExecutable(dir, undefined)), "LevelEditor.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("size still decides between two ordinary executables", () => {
  const dir = makeInstall({ "Small.exe": 1_000, "Large.exe": 5_000_000 });
  try {
    assert.equal(path.basename(findExecutable(dir, undefined)), "Large.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("config front-ends lose to the game they configure", () => {
  const dir = makeInstall({ "GameConfig.exe": 8_000_000, "Game.exe": 1_500_000 });
  try {
    assert.equal(path.basename(findExecutable(dir, undefined)), "Game.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an EAC-protected game launches through its bootstrap, not its binary", () => {
  /*
   * Strikers Club's real sizes, read off the Steam install: the EAC bootstrap
   * is 3.8MB beside a 162MB shipping binary, so ranking by size picked the
   * binary — and EAC refuses an unprotected launch, which surfaces to the
   * player as the game demanding to be run through Steam.
   */
  const dir = makeInstall({
    "start_protected_game.exe": 3_985_408,
    "UFG.exe": 524_288,
  });
  try {
    assert.equal(path.basename(findExecutable(dir, undefined)), "start_protected_game.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the anti-cheat installer is never mistaken for the game", () => {
  // EasyAntiCheat_EOS_Setup.exe ships in the same tree; the skip rule has to
  // keep matching it, or a package with no other candidate would launch it.
  const dir = makeInstall({
    "EasyAntiCheat_EOS_Setup.exe": 943_000,
    "start_protected_game.exe": 3_985_408,
  });
  try {
    assert.equal(path.basename(findExecutable(dir, undefined)), "start_protected_game.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a hint still wins over the bootstrap when a recipe names one", () => {
  // The bootstrap outranks ordinary executables, but a recipe that explicitly
  // names an executable is a deliberate statement and must still be honoured.
  const dir = makeInstall({
    "start_protected_game.exe": 3_985_408,
    "Launcher.exe": 800_000,
  });
  try {
    assert.equal(path.basename(findExecutable(dir, "Launcher.exe")), "Launcher.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an installer stub is never returned as the game executable", () => {
  const installerOnly = makeInstall({
    "tdm_installer.exe": 1_280_000,
  });
  try {
    const hint = exeHintFor({ slug: "the-dark-mod", exeHint: "^tdm_installer\\.exe$" });
    assert.equal(hint, "TheDarkModx64|TheDarkMod|DarkMod");
    assert.equal(findExecutable(installerOnly, hint), null);
    assert.equal(findExecutable(installerOnly, undefined), null);
  } finally {
    fs.rmSync(installerOnly, { recursive: true, force: true });
  }

  const completeInstall = makeInstall({
    "tdm_installer.exe": 1_280_000,
    "TheDarkModx64.exe": 15_000_000,
  });
  try {
    const hint = exeHintFor({ slug: "the-dark-mod" });
    const picked = findExecutable(completeInstall, hint);
    assert.ok(picked);
    assert.equal(path.basename(picked), "TheDarkModx64.exe");
  } finally {
    fs.rmSync(completeInstall, { recursive: true, force: true });
  }
});

test("installer hints are ignored for any recipe", () => {
  assert.equal(exeHintFor({ exeHint: "install.exe" }), undefined);
  assert.equal(exeHintFor({ exeHint: "setup.exe" }), undefined);
  assert.equal(exeHintFor({ exeHint: "unins000.exe" }), undefined);
  assert.equal(exeHintFor({ exeHint: "installer.exe", knownExePaths: ["Game.exe"] }), "Game.exe");
});

test("stalker-anomaly resolves AnomalyDX11 or AnomalyLauncher from bin or root", () => {
  const anomalyDir = makeInstall({
    "AnomalyLauncher.exe": 5_000_000,
    "bin/AnomalyDX11.exe": 18_000_000,
    "bin/AnomalyDX10.exe": 17_000_000,
    "tools/db_unpacker.exe": 500_000,
  });
  try {
    const hint = exeHintFor({ slug: "stalker-anomaly" });
    assert.ok(hint.includes("AnomalyLauncher"));
    assert.ok(hint.includes("AnomalyDX11"));
    const picked = findExecutable(anomalyDir, hint);
    assert.ok(picked);
    const base = path.basename(picked);
    assert.ok(base === "AnomalyDX11.exe" || base === "AnomalyLauncher.exe");
  } finally {
    fs.rmSync(anomalyDir, { recursive: true, force: true });
  }
});


for (const platform of ["linux", "darwin"]) {
  test(`${platform}: libraries and data cannot outrank the game binary`, () => {
    const dir = makeInstall({ "game": 100, "GameAssembly.so": 1000, "libSDL.so.2.0.0": 2000, "engine.dylib": 3000, "game.pk3": 4000, "assets.tar.gz": 5000 });
    try {
      const picker = loadPicker(platform);
      assert.equal(picker.findExecutable(dir), path.join(dir, "game"));
      assert.equal(picker.findExecutable(dir, "GameAssembly"), path.join(dir, "game"));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  test(`${platform}: a data-only directory is not an installed game`, () => {
    const dir = makeInstall({ "libgame.so.1": 1000, "game.ipk3": 2000, "textures.wad": 3000 });
    try { assert.equal(loadPicker(platform).findExecutable(dir), null); }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
}


test("Mac Finder metadata cannot masquerade as an application bundle", () => {
  const dir = makeInstall({ "__MACOSX/Game.app/Contents/._Info.plist": 100, "._game": 200 });
  try { assert.equal(loadPicker("darwin").findExecutable(dir), null); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test("Linux game client outranks its larger dedicated server", () => {
  const dir = makeInstall({ "xonotic-linux64-sdl": 100, "xonotic-linux64-dedicated": 2000 });
  try { assert.equal(loadPicker("linux").findExecutable(dir), path.join(dir, "xonotic-linux64-sdl")); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});


test("an exact Linux client hint beats a larger dedicated server substring", () => {
  const dir = makeInstall({ "etl": 100, "etlded": 5000 });
  try { assert.equal(loadPicker("linux").findExecutable(dir, "etl.exe"), path.join(dir, "etl")); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a hint saved as a pattern still picks its file (Solarus quests)", () => {
  const dir = makeInstall({ "solarus-run.exe": 10, "big-tool.exe": 1000 });
  try {
    assert.equal(path.basename(findExecutable(dir, "solarus-run\\.exe")), "solarus-run.exe");
    assert.equal(exeHintFor({ exeHint: "^8bit_killer\\.exe$" }), "8bit_killer.exe");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
