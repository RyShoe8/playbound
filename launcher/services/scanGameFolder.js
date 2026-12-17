"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");

const helpers = /(?:^|[ _.-])(?:unins\d*|uninstall\w*|install\w*|setup\w*|redist\w*|crash\w*|update\w*|server|editor|benchmark|helper|unitycrashhandler\w*)(?:$|[ _.-])/i;
const skipped = /^(?:windows|node_modules|appdata|\.git|__installer|_commonredist|redist|engine|plugins|support|system32|windowsapps)$/i;
const key = name => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const transient = /(?:^|[\\/])[^\\/]*\.playbound-(?:download|staging|rollback|prev|broken)(?:[\\/]|$)/i;

function candidate(exe, title, review = true) {
  const id = createHash("sha256").update(process.platform === "win32" ? exe.toLowerCase() : exe).digest("hex").slice(0,32);
  return { slug: "custom-folder-" + id, exe, dir: path.dirname(exe), title, provider: "Local", review };
}

// The caller supplies a game folder through the native chooser. Never follow links or execute files during discovery.
async function scanGameFolder(root, platform = process.platform) {
  const games = [];
  if (transient.test(root)) return { games, truncated: false };
  const queue = [{ dir: root, depth: 0 }];
  let truncated = false;
  for (let index = 0; index < queue.length; index++) {
    const { dir, depth } = queue[index];
    const children = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const binaries = [];
    for (const child of children) {
      if (child.name.startsWith(".") || skipped.test(child.name) || transient.test(child.name) || child.isSymbolicLink()) continue;
      const file = path.join(dir, child.name);
      if (child.isDirectory()) {
        if (platform === "darwin" && child.name.endsWith(".app")) {
          games.push(candidate(file, path.basename(file, ".app")));
        } else if (depth < 4 && queue.length < 2500) queue.push({ dir: file, depth: depth + 1 });
        else truncated = true;
      } else if (child.isFile() && !helpers.test(child.name)) {
        if (platform === "win32" && /\.exe$/i.test(child.name)) binaries.push(file);
        if (platform === "linux" && (/\.AppImage$/i.test(child.name) || key(child.name) === key(path.basename(dir))) &&
            ((await fs.stat(file).catch(() => null))?.mode & 0o111)) binaries.push(file);
      }
    }
    const primary = binaries.find(file => key(path.parse(file).name) === key(path.basename(dir)));
    for (const file of primary ? [primary] : binaries) games.push(candidate(file, path.parse(file).name.replace(/[_-]/g," ")));
  }
  return {games, truncated};
}
module.exports = { scanGameFolder };
