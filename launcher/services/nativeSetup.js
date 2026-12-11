"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
function executeWithInput(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd, detached: true, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "", failure;
    const stop = () => {
      failure ||= new Error(options.signal?.aborted ? "Installation cancelled" : "Publisher installer timed out");
      // The script starts download/extraction children. Stop the whole process
      // group before its staging directory can be cleaned up.
      if (child.pid) { try { process.kill(-child.pid, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") child.kill("SIGKILL"); } }
    };
    const timer = setTimeout(stop, options.timeout);
    options.signal?.addEventListener("abort", stop, { once: true });
    child.stdout.on("data", chunk => { stdout = (stdout + chunk.toString()).slice(-8192); });
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-8192); });
    child.stdin.on("error", () => {});
    child.stdin.end(options.input || "");
    child.on("error", error => { failure = error; });
    child.on("close", code => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", stop);
      if (failure || code !== 0) reject(Object.assign(failure || new Error(`Installer exited (${code})`), { stdout, stderr }));
      else resolve({ stdout, stderr });
    });
    if (options.signal?.aborted) stop();
  });
}

function setupFor(entry, platform = process.platform, arch = process.arch) {
  const spec = entry?.fixes?.nativeSetup?.[platform];
  if (!spec) return null;
  if (platform !== "linux" || spec.interpreter !== "bash" || !/^[a-f0-9]{64}$/.test(spec.sha256 || "") ||
      !Array.isArray(spec.architectures) || !spec.architectures.includes(arch) ||
      !Array.isArray(spec.args) || spec.args.length > 30 || !spec.args.every(a => typeof a === "string" && a.length < 1000 && !/[\0\r\n]/.test(a)) ||
      !Array.isArray(spec.executables) || !spec.executables.length || !spec.executables.every(p => typeof p === "string" && p.split("/").every(s => /^[A-Za-z0-9_.-]+$/.test(s) && s !== "." && s !== ".."))) {
    throw new Error("No valid native installer is configured for this platform and architecture.");
  }
  if (spec.termsUrl && !/^https:\/\/[^\s]+$/.test(spec.termsUrl)) throw new Error("Invalid publisher terms URL");
  return spec;
}

async function install(spec, script, staging, { run = executeWithInput, io = fs, signal, ask, openExternal } = {}) {
  if (signal?.aborted) throw Object.assign(new Error("Installation cancelled"), { code: "INSTALL_CANCELLED" });
  const bytes = await io.readFile(script);
  if (createHash("sha256").update(bytes).digest("hex") !== spec.sha256) throw new Error("Publisher installer checksum does not match the reviewed version.");
  if (spec.termsUrl) {
    if (!ask || !openExternal) throw new Error("Publisher terms require the player's confirmation.");
    let answer;
    do {
      answer = await ask({ title: "PlayBound setup: publisher terms", message: "Review the game's terms before installing", detail: `The publisher requires your agreement to these terms: ${spec.termsUrl}`, buttons: ["Agree and install", "Read terms", "Cancel"], defaultId: 2, cancelId: 2 });
      if (answer.response === 1) await openExternal(spec.termsUrl, { skipUtm: true });
    } while (answer.response === 1);
    if (answer.response !== 0) throw Object.assign(new Error("Installation cancelled"), { code: "INSTALL_CANCELLED" });
  }
  if (signal?.aborted) throw Object.assign(new Error("Installation cancelled"), { code: "INSTALL_CANCELLED" });
  await io.mkdir(staging, { recursive: true });
  const args = spec.args.map(a => a.replaceAll("{installDir}", staging));
  try {
    await run("/bin/bash", [script, ...args], { cwd: staging, signal, input: spec.termsUrl ? "y\n" : "", timeout: 60 * 60_000, maxBuffer: 8 * 1024 * 1024 });
  } catch (error) {
    if (signal?.aborted) throw Object.assign(new Error("Installation cancelled"), { code: "INSTALL_CANCELLED" });
    // Keep a bounded, plain-text diagnostic. Never register the setup program as the game.
    const detail = String(error.stderr || error.stdout || error.message).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").slice(-1800);
    throw new Error(`The publisher's Linux installer could not finish. ${detail}`, { cause: error });
  }
  for (const relative of spec.executables) {
    const candidate = path.resolve(staging, relative);
    try {
      const actual = await io.realpath(candidate);
      const rel = path.relative(await io.realpath(staging), actual);
      if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) continue;
      if (!(await io.stat(actual)).isFile()) continue;
      await io.access(actual, 1);
      return relative;
    } catch { /* try next architecture candidate */ }
  }
  throw new Error("The publisher's installer finished without a playable game. PlayBound kept your existing install.");
}

module.exports = { setupFor, install, executeWithInput };
