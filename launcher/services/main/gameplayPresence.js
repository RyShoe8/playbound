"use strict";
const { execFile } = require("node:child_process");

// Outpost remains open during sign-in and patching. Only its game runner
// loads Frontier. See Mogapedia/mhf-outpost v0.1.2 src/launcher.rs.
const frontier = "monster-hunter-frontier";
const runner = "mhf-iel-cli.exe";

function gameImages(slug) {
  return slug === frontier ? [runner] : [];
}

function runnerActive() {
  if (process.platform !== "win32") return false;
  return new Promise(resolve => {
    execFile("tasklist", ["/FI", "IMAGENAME eq " + runner, "/FO", "CSV", "/NH"],
      { windowsHide: true, timeout: 3000, encoding: "utf8" },
      (error, stdout) => resolve(!error && /^"mhf-iel-cli\.exe",/im.test(stdout)));
  });
}

async function presenceGame(launches, probe = runnerActive) {
  for (const [slug, launch] of launches) {
    if (slug !== frontier) return slug;
    if (await probe() && launches.get(slug) === launch) return slug;
  }
  return null;
}

function presenceFields(payload, playing) {
  const id = payload.gameId || playing;
  const status = payload.status || (playing ? "playing" : "online");
  if (status === "playing" && id === frontier && playing !== frontier) {
    return { status: playing ? "playing" : "online", gameId: playing };
  }
  return { status, gameId: id };
}

module.exports = { gameImages, presenceGame, presenceFields };
