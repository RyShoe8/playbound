"use strict";

const { execFile } = require("node:child_process");
const path = require("node:path").win32;

// A store client can outlive the process PlayBound launched. Match the full
// installed path locally. Never guess between games sharing a runtime.
function matchRunningInstall(installs, paths) {
  const running = new Set(paths.filter(Boolean).map(p => path.normalize(p).toLowerCase()));
  const matches = [];
  for (const [slug, game] of Object.entries(installs)) {
    if (!game || slug === "__mods__") continue;
    const editions = Object.entries(game.editions || {});
    if (!editions.length) editions.push([game.editionSlug, game]);
    for (const [editionSlug, info] of editions) {
      const exe = info?.exe;
      if (typeof exe !== "string" || !path.isAbsolute(exe) || !/\.exe$/i.test(exe)) continue;
      if (/^(steam|galaxyclient|epicgameslauncher|explorer|javaw?|cmd|powershell)\.exe$/i.test(path.basename(exe))) continue;
      if (running.has(path.normalize(exe).toLowerCase())) matches.push({ slug, editionSlug });
    }
  }
  if (!matches.length || matches.some(m => m.slug !== matches[0].slug)) return null;
  return matches.length === 1 ? matches[0] : { slug: matches[0].slug };
}

function runningInstall(installs) {
  if (process.platform !== "win32" || !process.env.SystemRoot) return Promise.resolve(null);
  const shell = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return new Promise(resolve => {
    execFile(shell, ["-NoProfile", "-NonInteractive", "-Command",
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process | Where-Object MainWindowHandle -ne 0 | Select-Object -ExpandProperty Path -ErrorAction SilentlyContinue"],
      { timeout: 1800, windowsHide: true }, (error, stdout) =>
        resolve(error ? null : matchRunningInstall(installs, stdout.split(/\r?\n/))));
  });
}

module.exports = { matchRunningInstall, runningInstall };
