"use strict";
const path = require("node:path");
const VALUE = "{4C5C32FF-BB9D-43B0-B5B4-2D72E54EAAA4}";

function parseSavedGames(output, env) {
  if (typeof output !== "string") throw new Error("Invalid Windows Saved Games location");
  const entries = output.split(/\r?\n/).filter(line => line.trimStart().toUpperCase().startsWith(VALUE));
  if (entries.length !== 1) throw new Error("Invalid Windows Saved Games location");
  const record = entries[0].trimStart().slice(VALUE.length).match(/^\s+(REG_SZ|REG_EXPAND_SZ)\s+(.+)$/);
  if (!record) throw new Error("Invalid Windows Saved Games location");
  let value = record[2];
  if (record[1] === "REG_EXPAND_SZ") {
    value = value.replace(/%([^%]+)%/g, (token, name) => {
      const keys = Object.keys(env).filter(key => key.toLowerCase() === name.toLowerCase());
      return keys.length === 1 && typeof env[keys[0]] === "string" ? env[keys[0]] : token;
    });
  }
  // isAbsolute alone accepts drive-relative \\folder on Windows. Never let an
  // unresolved variable, device path, ADS, or normalized traversal pick a root.
  const absolute = /^[A-Za-z]:[\\/]/.test(value) || /^\\\\[^\\/]+\\[^\\/]+(?:\\|$)/.test(value);
  const parsed = path.win32.parse(value);
  const parts = value.slice(parsed.root.length).replace(/[\\/]$/, "").split(/[\\/]/);
  const uncRoot = value.startsWith("\\\\") ? parsed.root.slice(2).split("\\").filter(Boolean) : [];
  if (!absolute || /[%\x00-\x1f"<>|*?]/.test(value) || /^\\\\[?.]\\/.test(value) ||
      !parts.length || [...uncRoot, ...parts].some(part => !part || part === "." || part === ".." || /[:. ]$/.test(part) || part.includes(":"))) {
    throw new Error("Invalid Windows Saved Games location");
  }
  return path.win32.normalize(value);
}

// The Windows known folder can be redirected independently of USERPROFILE.
// Re-read on each resolution: redirection may change while the launcher runs.
// Query only this value. reg status 1 does NOT distinguish missing from denied;
// no registry failure can authorize a guessed HOME/Saved Games fallback.
function windowsSavedGames({ platform = process.platform, env = process.env,
  execFileSync = require("node:child_process").execFileSync } = {}) {
  if (platform !== "win32") return null;
  try {
    const output = execFileSync("reg.exe", [
      "query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders",
      "/v", VALUE,
    ], { encoding: "utf8", windowsHide: true, timeout: 2500, maxBuffer: 64 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    return parseSavedGames(output, env);
  } catch {
    // No raw registry output, environment values or account names in errors.
    // The code lets save reporting tell this apart from an unknown failure.
    throw Object.assign(new Error("Cannot resolve Windows Saved Games folder"), { code: "SAVED_GAMES_UNKNOWN" });
  }
}

module.exports = { windowsSavedGames };
