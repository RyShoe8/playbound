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
    if (launch.gameplayClients && !matchesClient(launch.gameplayClients, launch.executable)) continue;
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

// A store handoff is not a game. Require a catalog client and let the
// existing process watcher own start and end. Never expose a local import.
function matchesClient(clients, exe) {
  if (!Array.isArray(clients) || typeof exe !== "string") return false;
  const name = require("node:path").win32.basename(exe).toLowerCase();
  return clients.some(client => typeof client === "string" && client.toLowerCase() === name);
}

function createStorePresence(notify) {
  const sessions = new Map();
  return {
    current: () => sessions.values().next().value || null,
    watch(slug, clients, exe) {
      if (!matchesClient(clients, exe)) return null;
      const key = Symbol();
      return {
        start() {
          if (sessions.has(key)) return;
          sessions.set(key, slug);
          notify();
        },
        end() {
          if (sessions.delete(key)) notify();
        },
      };
    },
  };
}

// A failed process lookup may delay cleanup elsewhere, but it cannot
// establish a launch. The watcher already tolerates a transient miss.
function confirmedStoreProcess(result) {
  return result?.certain === true && result.running === true;
}

module.exports = { confirmedStoreProcess, gameImages, presenceGame, presenceFields, matchesClient, createStorePresence };
