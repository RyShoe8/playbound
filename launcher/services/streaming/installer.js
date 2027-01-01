"use strict";

// Only entered by the interactive Windows installer. No account, device
// registration, host permission or application entry is needed at this point.
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const { rubylightActive } = require("./native");
const setup = require("./setup");
const nightjar = require("./nightjar");

async function registered(role) {
  // The service can be stopped and both installers allow a custom directory.
  const uninstall = "\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\";
  const keys =
    role === "host"
      ? ["HKLM" + uninstall + "Butterpollo", "HKLM\\SYSTEM\\CurrentControlSet\\Services\\RubylightService"]
      : ["HKCU", "HKLM"].map((hive) => hive + uninstall + "{6A3C8F12-5E7B-4D2A-9C41-7B0E8D3F2A65}_is1");
  const reg = path.join(process.env.SystemRoot, "System32", "reg.exe");
  for (const key of keys) {
    for (const view of ["/reg:64", "/reg:32"]) {
      try {
        await promisify(execFile)(reg, ["query", key, view], { ...nightjar.runOptions(), timeout: 5000 });
        return true;
      } catch (error) {
        if (error.code !== 1) throw error;
      }
    }
  }
  return false;
}
function clientInstalled() {
  try {
    return !!nightjar.executable();
  } catch {
    return false;
  }
}
async function provision(
  dir,
  {
    exists = registered,
    client = clientInstalled,
    host = rubylightActive,
    install = setup.install,
    wait = delay,
  } = {},
) {
  // Finish the receiver even if Windows declines the optional host driver.
  // Each installer runs once, without competing installer locks.
  let failed = 0;
  for (const role of ["client", "host"]) {
    try {
      const present = role === "host" ? host : client;
      const current = await present();
      if (current?.unsupported) throw Error("Incompatible existing host");
      if (current) continue;
      if (await exists(role)) throw Error("Existing installation needs attention");
      await install(role, dir, () => {}, AbortSignal.timeout(120000));
      let result = await present();
      for (let retry = 0; role === "host" && !result && retry < 5; retry++) {
        await wait(1000);
        result = await present();
      }
      if (!result || result.unsupported) throw Error("Setup incomplete");
    } catch {
      failed |= role === "host" ? 2 : 1;
    }
  }
  return failed;
}
module.exports = { provision, registered };
