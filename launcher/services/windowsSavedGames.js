const path = require("path");
let cached;

// The Windows known folder can be redirected independently of USERPROFILE.
// Read its per-user registry location once; never enumerate other settings.
function windowsSavedGames() {
  if (process.platform !== "win32") return null;
  if (cached !== undefined) return cached;
  const fallback = path.join(require("os").homedir(), "Saved Games");
  try {
    const output = require("child_process").execFileSync("reg.exe", [
      "query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders",
      "/v", "{4C5C32FF-BB9D-43B0-B5B4-2D72E54EAAA4}",
    ], { encoding: "utf8", windowsHide: true, timeout: 5000, stdio: ["ignore", "pipe", "pipe"] });
    const value = output.match(/REG_(?:EXPAND_)?SZ\s+(.+)/)?.[1]?.trim();
    const expanded = value?.replace(/%([^%]+)%/g, (token, name) => process.env[name] || token);
    if (!expanded || expanded.includes("%") || !path.isAbsolute(expanded)) throw new Error("Invalid Saved Games location");
    cached = expanded;
  } catch (error) {
    // reg returns 1 for an absent value; this is Windows' default location.
    if (error.status !== 1) throw new Error("Cannot resolve Windows Saved Games folder");
    cached = fallback;
  }
  return cached;
}

module.exports = { windowsSavedGames };
