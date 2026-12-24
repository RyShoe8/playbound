const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  isUnknownHorizonsSlug,
  resolveUnknownHorizonsLaunch,
} = require("./unknownHorizonsLaunch");

assert.strictEqual(isUnknownHorizonsSlug("unknown-horizons"), true);
assert.strictEqual(isUnknownHorizonsSlug("other"), false);

const root = fs.mkdtempSync(path.join(os.tmpdir(), "uh-launch-"));
const gameDir = path.join(root, "unknown-horizons");
const pyDir = path.join(root, "python");
const fifeDir = path.join(pyDir, "Lib", "site-packages", "fife");
fs.mkdirSync(gameDir, { recursive: true });
fs.mkdirSync(fifeDir, { recursive: true });
const script = path.join(gameDir, "run_uh.py");
const bat = path.join(gameDir, "run_uh.bat");
const python = path.join(pyDir, "python.exe");
const pythonw = path.join(pyDir, "pythonw.exe");
fs.writeFileSync(script, "# stub\n");
fs.writeFileSync(bat, "@echo off\n");
fs.writeFileSync(python, "");
fs.writeFileSync(pythonw, "");
fs.writeFileSync(path.join(fifeDir, "libpng16-16.dll"), "");

const fromBat = resolveUnknownHorizonsLaunch(bat, undefined, "win32");
assert.ok(fromBat);
assert.strictEqual(fromBat.exe, python, "prefer python.exe (matches run_uh.bat)");
assert.deepStrictEqual(fromBat.args, [script, "--debug-log-only"]);
assert.strictEqual(fromBat.cwd, gameDir);
assert.ok(fromBat.env?.PATH?.startsWith(fifeDir), "FIFE DLL dir must lead PATH");
assert.ok(fromBat.env.PATH.includes(pyDir));

const mac = resolveUnknownHorizonsLaunch(bat, undefined, "darwin");
assert.strictEqual(mac.cwd, gameDir);
assert.strictEqual(mac.exe, python);
assert.deepStrictEqual(mac.args, ["run_uh.py", "--debug-log-only"]);
assert.ok(mac.env.WINEPATH.includes("\\site-packages\\fife"));
assert.strictEqual(mac.env.PATH, undefined);

// The installer and Play must agree on the Wine prefix, including Intel Macs.
const { selectDownloadUrl } = require("./downloadSelection");
const { buildRunnerLaunchSpec } = require("./CompatibilityRunner");
const entry = require("../catalog").find(game => game.slug === "unknown-horizons");
const options = {
  platform: "darwin", gameSlug: entry.slug, appDataPath: root, fixes: entry.fixes,
  availableRunners: [{type:"wine", binaryPath:"/mock/wine"}, {type:"crossover", binaryPath:"/mock/crossover"}],
};
for (const arch of ["x64", "arm64"]) {
  assert.strictEqual(selectDownloadUrl(entry, "darwin", arch), entry.url);
}
const setup = buildRunnerLaunchSpec(path.join(root, entry.fileName), ["/VERYSILENT"], options);
const play = buildRunnerLaunchSpec(mac.exe, mac.args, {...options, env:mac.env});
assert.strictEqual(setup.command, "/mock/crossover");
assert.strictEqual(play.command, setup.command);
assert.strictEqual(play.env.WINEPREFIX, path.join(root, "prefixes", entry.slug));
assert.strictEqual(play.env.WINEPREFIX, setup.env.WINEPREFIX);
assert.strictEqual(play.env.WINEPATH, mac.env.WINEPATH);
assert.deepStrictEqual(play.args, [python, "run_uh.py", "--debug-log-only"]);
assert.ok(entry.knownExePaths.includes("%COMPAT_PREFIXES%/unknown-horizons/drive_c/Unknown-Horizons/unknown-horizons/run_uh.bat"));

const fromPy = resolveUnknownHorizonsLaunch(script, root);
assert.ok(fromPy);
assert.strictEqual(fromPy.exe, python);

/*
 * Official installs live at C:\Unknown-Horizons and are always tried last.
 * A random missing path only stays null when that fallback is absent too.
 */
if (!fs.existsSync(path.join("C:\\Unknown-Horizons", "unknown-horizons", "run_uh.py"))) {
  assert.strictEqual(
    resolveUnknownHorizonsLaunch(path.join(os.tmpdir(), "no-such-uh-install", "missing.bat")),
    null
  );
}

fs.rmSync(root, { recursive: true, force: true });
console.log("unknownHorizonsLaunch.test.js: ok");
