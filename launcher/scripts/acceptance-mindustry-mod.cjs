/* Windows native acceptance with already-downloaded, reviewed mod trees.
 * Usage: node scripts/acceptance-mindustry-mod.cjs JAVA JAR OLD_TREE NEW_TREE NEW_OUTPUT
 * Trees retain the upstream archive's single root folder. Never uses the player's profile.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { mergeModFiles, snapshotModFiles, restoreModFiles } = require("../services/autoUpdate");
const hash = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
function inventory(root, dir = root, out = {}) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    assert.ok(!item.isSymbolicLink(), "Linked test input is not supported");
    if (item.isDirectory()) inventory(root, file, out);
    else out[path.relative(root, file).split(path.sep).join("/")] = hash(file);
  }
  return out;
}
async function main() {
  assert.equal(process.platform, "win32", "This acceptance driver uses Windows APPDATA isolation");
  const [javaArg, jarArg, oldArg, newArg, outputArg] = process.argv.slice(2);
  assert.ok(javaArg && jarArg && oldArg && newArg && outputArg, "JAVA JAR OLD_TREE NEW_TREE NEW_OUTPUT required");
  const [java, jar, oldTree, newTree] = [javaArg, jarArg, oldArg, newArg].map(file => fs.realpathSync(file));
  const output = path.resolve(outputArg);
  fs.mkdirSync(output); // Refuse existing profiles, including symlinks.
  const profile = path.join(output, "Mindustry");
  const target = path.join(profile, "mods");
  fs.mkdirSync(target, { recursive: true });
  const evidence = { status: "running", jarSha256: hash(jar), oldFiles: inventory(oldTree), newFiles: inventory(newTree), runs: [] };
  const record = () => fs.writeFileSync(path.join(output, "acceptance.json"), JSON.stringify(evidence, null, 2) + "\n");
  record();
  try {
    const stamps = mergeModFiles(oldTree, target, null);
    const original = inventory(target);
    fs.writeFileSync(path.join(profile, "player-setting-sentinel.txt"), "preserve player files");
    const backupDir = path.join(output, "rollback");
    const backup = { dir: backupDir, ...snapshotModFiles(newTree, target, stamps, backupDir) };
    mergeModFiles(newTree, target, stamps);
    assert.deepEqual(inventory(target), inventory(newTree));
    evidence.updateFilesMatch = true;
    // An independent observer checks actual client initialization, then exits.
    // The upstream mod's files are not edited by this instrumentation.
    const observer = path.join(target, "playbound-acceptance-observer");
    fs.mkdirSync(path.join(observer, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(observer, "mod.json"), JSON.stringify({ name: "playbound-acceptance-observer", minGameVersion: 136, version: "1" }));
    fs.writeFileSync(path.join(observer, "scripts", "main.js"),
      'Events.on(ClientLoadEvent, () => { Timer.schedule(() => { var m = Vars.mods.getMod("time-control"); Log.info("PB_ACCEPTANCE_CLIENT_LOADED " + (m == null ? "missing" : m.state)); Core.app.exit(); }, 3); });');
    async function run(label) {
      const logFile = path.join(output, `${label}.log`);
      const fd = fs.openSync(logFile, "wx");
      const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "APPDATA"));
      env.APPDATA = output;
      let timedOut = false;
      let result;
      try {
        const child = spawn(java, ["-Xmx768m", "-Dnodiscord=true", `-Duser.home=${output}`, "-jar", jar, "-width", "960", "-height", "540", "-maximized", "false"],
          { cwd: output, env, windowsHide: true, stdio: ["ignore", fd, fd] });
        const timer = setTimeout(() => { timedOut = true; child.kill(); }, 120000);
        try {
          result = await new Promise((resolve, reject) => {
            child.once("error", reject);
            child.once("exit", (code, signal) => resolve({ code, signal }));
          });
        } finally { clearTimeout(timer); }
      } finally { fs.closeSync(fd); }
      const log = fs.readFileSync(logFile, "utf8");
      const initialized = log.includes("PB_ACCEPTANCE_CLIENT_LOADED enabled");
      const scriptError = /(?:EcmaError|JavaScriptException|Error loading script|TypeError|ReferenceError)/i.test(log);
      evidence.runs.push({ label, ...result, timedOut, initialized, scriptError, logSha256: hash(logFile) });
      record();
      return result.code === 0 && !timedOut && initialized && !scriptError;
    }
    evidence.updatedClientLoaded = await run("updated");
    evidence.rollback = restoreModFiles(backup, target);
    const restored = inventory(target);
    for (const key of Object.keys(restored)) if (key.startsWith("playbound-acceptance-observer/")) delete restored[key];
    assert.deepEqual(restored, original);
    assert.equal(fs.readFileSync(path.join(profile, "player-setting-sentinel.txt"), "utf8"), "preserve player files");
    evidence.rollbackFilesMatch = true;
    evidence.restoredClientLoaded = await run("restored");
    evidence.status = evidence.updatedClientLoaded && evidence.restoredClientLoaded ? "passed-native-initialization" : "native-initialization-failed";
    if (!evidence.updatedClientLoaded || !evidence.restoredClientLoaded) process.exitCode = 1;
  } catch (error) {
    evidence.status = "failed";
    evidence.error = error.message;
    process.exitCode = 1;
  } finally { record(); }
  console.log(JSON.stringify(evidence, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
