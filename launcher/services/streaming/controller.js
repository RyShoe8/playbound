"use strict";
const path = require("node:path");
const { execFile } = require("node:child_process");

function controllerSlots(app) {
  const base = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, "../../resources");
  const helper = path.join(base, "scripts", "PlayBound.VoiceButtons.exe");
  return new Promise((resolve, reject) =>
    execFile(helper, ["slots"], { timeout: 1800, windowsHide: true }, (err, out) => {
      if (err || !/^(?:[0-9]|1[0-5])$/.test(out.trim())) return reject(Error("HOST_CONTROLLER_UNAVAILABLE"));
      resolve(Number(out.trim()));
    }),
  );
}

// The old local pads must not silently count as the remote player's pad.
// Slots establish availability only. The bridge separately checks identity.
async function waitForController(
  before,
  probe,
  cancelled,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, 300)),
) {
  for (let i = 0; i < 24; i++) {
    if (cancelled()) throw Error("HOST_CANCELLED");
    const added = (await probe()) & ~before;
    if (added && !(added & (added - 1))) return;
    if (added) break;
    await wait();
  }
  throw Error("HOST_CONTROLLER_UNAVAILABLE");
}
module.exports = { controllerSlots, waitForController };
