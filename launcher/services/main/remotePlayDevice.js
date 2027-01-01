"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

function deviceHeaders(dir, storage) {
  const file = path.join(dir, "remote-play.device");
  if (!storage.isEncryptionAvailable()) throw Error("Windows secure storage unavailable.");
  let key;
  if (fs.existsSync(file)) {
    const data = fs.readFileSync(file);
    key = storage.decryptString(data);
  } else {
    const bytes = crypto.randomBytes(32);
    key = bytes.toString("hex");
    fs.writeFileSync(file, storage.encryptString(key), { mode: 0o600, flag: "wx" });
  }
  return { "x-playbound-stream-key": key };
}

function processWindow(child, birth) {
  if (
    process.platform !== "win32" ||
    !Number.isSafeInteger(child?.pid) ||
    child.pid < 1 ||
    child.exitCode != null ||
    child.signalCode != null ||
    child.killed ||
    (birth && !/^\d{15,20}$/.test(birth))
  )
    return Promise.resolve("");
  const query =
    `$p=Get-Process -Id ${child.pid} -ErrorAction Stop; $stamp=$p.StartTime.ToUniversalTime().Ticks.ToString(); ` +
    (birth ? `if($stamp -eq '${birth}'){ $p.CloseMainWindow() }` : "$stamp");
  return new Promise((resolve) =>
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", query],
      { windowsHide: true, timeout: 3500 },
      (err, out) => resolve(err ? "" : out.trim()),
    ),
  );
}
module.exports = { deviceHeaders, processWindow };
