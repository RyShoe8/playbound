"use strict";
const { execFileSync } = require("node:child_process");

// One fresh, bounded process inventory per safety boundary. Never cache absence.
function probeWindowsImages(imageNames, { platform = process.platform, exec = execFileSync } = {}) {
  const unknown = { running: false, certain: false };
  if (platform !== "win32" || !Array.isArray(imageNames) || !imageNames.length ||
      imageNames.some(name => typeof name !== "string" || !name || /[\\/\r\n\0]/.test(name))) return unknown;
  const names = new Set(imageNames.map(name => name.toLowerCase()));
  try {
    const output = exec("tasklist.exe", ["/FO", "CSV", "/NH"], {
      encoding: "utf8", windowsHide: true, timeout: 1000, maxBuffer: 4 * 1024 * 1024,
    });
    if (typeof output !== "string" || !output.trim() || Buffer.byteLength(output) > 4 * 1024 * 1024) return unknown;
    let running = false;
    for (const line of output.trim().split(/\r?\n/)) {
      // Non-verbose tasklist CSV has exactly five quoted columns. Reject errors,
      // partial output and unexpected formats instead of interpreting as absence.
      const match = /^"((?:[^"]|"")*)","((?:[^"]|"")*)","((?:[^"]|"")*)","((?:[^"]|"")*)","((?:[^"]|"")*)"$/.exec(line);
      if (!match || !match[1] || !/^\d+$/.test(match[2]) || !/^\d+$/.test(match[4]) || !match[5]) return unknown;
      const image = match[1].replaceAll('""', '"').toLowerCase();
      if (names.has(image)) running = true;
    }
    return { running, certain: true };
  } catch { return unknown; }
}

module.exports = { probeWindowsImages };
