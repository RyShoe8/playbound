"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { validateRuntime } = require("./modLaunchConfig");
const pending = new Map();

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function checkedExecutable(folder, candidate, hint) {
  if (fs.lstatSync(folder).isSymbolicLink()) throw new Error("Runtime cache directory is a symlink");
  if (!candidate || path.basename(candidate) !== hint || !inside(folder, path.resolve(candidate))) {
    throw new Error(`Runtime archive does not contain the requested executable: ${hint}`);
  }
  // Reject links in the selected path, including a replaced cache directory.
  let current = path.resolve(candidate);
  while (current !== folder) {
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error("Runtime executable path contains a symlink");
    current = path.dirname(current);
  }
  if (!inside(fs.realpathSync(folder), fs.realpathSync(candidate))) throw new Error("Runtime executable escapes cache");
  if (hint.endsWith(".app")) {
    const binaries = path.join(candidate, "Contents", "MacOS");
    if (fs.lstatSync(path.dirname(binaries)).isSymbolicLink() || fs.lstatSync(binaries).isSymbolicLink()) throw new Error("Runtime app executable path contains a symlink");
    if (!inside(fs.realpathSync(candidate), fs.realpathSync(binaries))) throw new Error("Runtime app binary escapes bundle");
    const files = fs.readdirSync(binaries).filter(name => fs.statSync(path.join(binaries, name)).isFile());
    if (!files.length) throw new Error("Runtime app has no executable");
    for (const file of files) {
      if (fs.lstatSync(path.join(binaries, file)).isSymbolicLink()) throw new Error("Runtime app binary is a symlink");
      if (!inside(fs.realpathSync(candidate), fs.realpathSync(path.join(binaries, file)))) throw new Error("Runtime app binary escapes bundle");
    }
  } else if (!fs.statSync(candidate).isFile()) throw new Error("Runtime executable is not a file");
  return candidate;
}

async function ensureModRuntime(descriptor, deps) {
  const platform = deps.platform || process.platform, arch = deps.arch || process.arch;
  const runtime = validateRuntime(descriptor, platform);
  // No slug or URL in the identity: all mods using the same verified engine share it.
  const key = crypto.createHash("sha256").update(JSON.stringify([platform, arch, runtime.sha256, runtime.archive, runtime.exeHint])).digest("hex");
  fs.mkdirSync(deps.root, { recursive: true });
  const root = fs.realpathSync(deps.root), folder = path.join(root, key);
  if (pending.has(folder)) return pending.get(folder);
  const install = async () => {
    if (fs.existsSync(folder)) {
      if (fs.lstatSync(folder).isSymbolicLink()) throw new Error("Runtime cache directory is a symlink");
      const manifest = JSON.parse(await fs.promises.readFile(path.join(folder, "runtime.json"), "utf8"));
      if (manifest.sha256 !== runtime.sha256 || typeof manifest.executable !== "string" ||
          path.isAbsolute(manifest.executable) || manifest.executable.split(/[/\\]/).some(part => !part || part === "." || part === "..")) throw new Error("Invalid runtime cache manifest");
      return checkedExecutable(folder, path.resolve(folder, manifest.executable), runtime.exeHint);
    }
    const staging = await fs.promises.mkdtemp(path.join(root, ".staging-"));
    const payload = path.join(staging, "payload"), archive = path.join(staging, `runtime.${runtime.archive}`);
    try {
      await fs.promises.mkdir(payload);
      // This descriptor has come from the trusted catalog and passed validation.
      deps.registerDownloadHostFromUrl(runtime.url);
      await deps.downloadTo(runtime.url, archive);
      await deps.verifyChecksumSha256(archive, runtime.sha256);
      await (runtime.archive === "dmg" ? deps.extractDmg : deps.extractZip)(archive, payload);
      const exe = checkedExecutable(payload, deps.findExecutable(payload, runtime.exeHint), runtime.exeHint);
      const relative = path.relative(payload, exe);
      await fs.promises.writeFile(path.join(payload, "runtime.json"), JSON.stringify({ sha256: runtime.sha256, executable: relative }), { flag: "wx" });
      // Promote only a complete, verified runtime. Staging holds the download separately.
      await fs.promises.rename(payload, folder);
      return checkedExecutable(folder, path.join(folder, relative), runtime.exeHint);
    } finally {
      // Only this mkdtemp directory may be removed, never catalog-provided paths.
      if (!inside(root, staging) || !path.basename(staging).startsWith(".staging-") || fs.lstatSync(staging).isSymbolicLink()) {
        throw new Error("Unsafe runtime staging cleanup path");
      }
      await fs.promises.rm(staging, { recursive: true, force: true });
    }
  };
  const job = install();
  pending.set(folder, job);
  try { return await job; } finally { pending.delete(folder); }
}

module.exports = { ensureModRuntime };
