/* Run the installed game's own profiler in a fresh, isolated profile.
 * Usage: node scripts/acceptance-stk.cjs EXE DATA_ROOT OUTPUT [baseline|reduced]
 * OUTPUT must not exist. This is evidence collection, not a catalog preset.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");

async function main() {
  const [exeArg, dataArg, outArg, variant = "baseline"] = process.argv.slice(2);
  if (!exeArg || !dataArg || !outArg || !["baseline", "reduced"].includes(variant)) {
    throw new Error("Usage: acceptance-stk.cjs EXE DATA_ROOT NEW_OUTPUT [baseline|reduced]");
  }
  const exe = fs.realpathSync(exeArg);
  const data = fs.realpathSync(dataArg);
  const output = path.resolve(outArg);
  if (!fs.existsSync(path.join(data, "data", "supertuxkart.1.5"))) {
    throw new Error("Expected SuperTuxKart 1.5 data root");
  }
  // Refuse an existing directory, including a symlink or a player's profile.
  fs.mkdirSync(output);
  const args = ["--profile-time=45", "--track=lighthouse", "--numkarts=8",
    "--seed=42", "--windowed", "--screensize=1280x720", "--no-high-scores", "--disable-polling"];
  if (variant === "reduced") args.push("--disable-dynamic-lights", "--disable-hd-textures",
    "--disable-motion-blur", "--disable-mlaa", "--disable-ssao", "--shadows=0");
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(exe)) hash.update(chunk);
  const evidence = { game: "supertuxkart", version: "1.5", variant,
    executableSha256: hash.digest("hex"), args, startedAt: new Date().toISOString(),
    dataRoot: data, profileRoot: output, windowsHide: true,
    limitations: ["Single-machine automated profiling; not visual or multiplayer acceptance",
      "Fresh profile and caches; background load and driver state are not controlled",
      "No first-launch recipe activation: the game uses XML, unsupported by hardware-defaults"] };
  fs.writeFileSync(path.join(output, "run.json"), JSON.stringify(evidence, null, 2));
  const stdout = fs.openSync(path.join(output, "console.log"), "wx");
  const stderr = fs.openSync(path.join(output, "stderr.log"), "wx");
  try {
    const child = spawn(exe, args, { cwd: data, windowsHide: true,
      env: { ...process.env, SUPERTUXKART_SAVEDIR: output, SUPERTUXKART_DATADIR: data },
      stdio: ["ignore", stdout, stderr] });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 600000);
    try {
      const result = await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", (code, signal) => resolve({ code, signal }));
      });
      Object.assign(evidence, result, { timedOut, finishedAt: new Date().toISOString() });
    } catch (error) {
      Object.assign(evidence, { code: null, error: error.message, timedOut,
        finishedAt: new Date().toISOString() });
    } finally { clearTimeout(timer); }
  } finally { fs.closeSync(stdout); fs.closeSync(stderr); }
  const log = fs.readFileSync(path.join(output, "console.log"), "utf8");
  const match = log.match(/Number of frames:\s*(\d+) time ([\d.]+), Average FPS: ([\d.]+)/);
  evidence.measurement = match ? { frames: Number(match[1]), seconds: Number(match[2]),
    averageFps: Number(match[3]) } : null;
  fs.writeFileSync(path.join(output, "run.json"), JSON.stringify(evidence, null, 2) + "\n");
  console.log(JSON.stringify(evidence, null, 2));
  if (evidence.code !== 0 || evidence.timedOut || !match) process.exitCode = 1;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
