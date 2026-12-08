"use strict";
const path = require("node:path");
const { execFile } = require("node:child_process");

// Never block Electron's main thread while checking an external process.
async function assertNativeProcessClosed(runtime, { run = execFile } = {}) {
  const name = runtime?.executable && path.basename(runtime.executable);
  if (!name || /[\r\n\0]/.test(name)) throw new Error("Game process identity is unavailable");
  const windows = runtime.platform === "win32";
  if (!windows && !["linux", "darwin"].includes(runtime.platform)) throw new Error("Unsupported process platform");
  const command = windows ? "tasklist" : "pgrep";
  const args = windows ? ["/FI", `IMAGENAME eq ${name}`, "/NH"] : ["-x", name.replace(/\.exe$/i, "")];
  await new Promise((resolve, reject) => run(command, args,
    { encoding: "utf8", windowsHide: true, timeout: 5000, maxBuffer: 1024 * 1024, shell: false },
    (error, stdout) => {
      if (!windows && error?.code === 1 && !error.killed) return resolve();
      if (error || (!windows || String(stdout).toLowerCase().includes(name.toLowerCase()))) {
        return reject(new Error("Close the game before accessing its saves; process activity must be known"));
      }
      resolve();
    }));
}
module.exports = { assertNativeProcessClosed };
