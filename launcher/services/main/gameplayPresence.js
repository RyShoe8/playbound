"use strict";
const { execFile } = require("node:child_process");

// Outpost remains open during sign-in and patching. Only its game runner
// loads Frontier. See Mogapedia/mhf-outpost v0.1.2 src/launcher.rs.
const frontier = "monster-hunter-frontier";
const runner = "mhf-iel-cli.exe";

const handoffs = new Map(Object.entries({
  "valorant": "VALORANT-Win64-Shipping.exe",
  "dragons-dogma-online": "DDO.exe",
  "project-reality-bf2": "PRBF2.exe",
  "minecraft": "Minecraft.Windows.exe"
}));
const managedTitles = new Set(["soccer-brawl", "super-sidekicks"]);

// Riot and LegacyDDON ship via edition installers even without a base recipe.
function clientTargets(slug, clients) {
  if (clients != null) return clients;
  if (slug === "valorant" || slug === "dragons-dogma-online") return [handoffs.get(slug)];
  return undefined;
}

function gameImages(slug, clients, probeGameplayClient = false) {
  const image = handoffs.get(slug);
  if (image && matchesClient(clients, image)) return [image];
  // Never use a launch path, command, glob or general-purpose runtime as
  // the target. A catalog handoff has exactly one reviewed Windows image.
  if (!image && slug !== frontier && !managedTitles.has(slug) && probeGameplayClient === true &&
      Array.isArray(clients) && clients.length === 1 && typeof clients[0] === "string" &&
      /^[\w][\w .'-]{0,115}\.exe$/i.test(clients[0]) &&
      !/^(?:steam|launcher|setup|javaw?|dosbox|retroarch|pythonw?|game)\.exe$/i.test(clients[0])) {
    return [clients[0]];
  }
  return slug === frontier ? [runner] : [];
}

function runnerActive(image) {
  if (process.platform !== "win32") return false;
  return new Promise(resolve => {
    execFile("tasklist", ["/FI", "IMAGENAME eq " + image, "/FO", "CSV", "/NH"],
      { windowsHide: true, timeout: 3000, encoding: "utf8" },
      (error, stdout) => resolve(!error && stdout.toLowerCase().startsWith('"' + image.toLowerCase() + '",')));
  });
}

async function presenceGame(launches, probe = runnerActive) {
  for (const [slug, launch] of launches) {
    if (launch.custom) continue;
    if (launch.verifiedGog !== undefined) {
      if (launch.verifiedGog && launch.child?.pid > 0 && launch.child.exitCode === null &&
          launch.child.signalCode == null && !launch.child.killed) return slug;
      continue;
    }
    const [image] = gameImages(slug, launch.gameplayClients, launch.probeGameplayClient);
    if (image) {
      if (await probe(image) && launches.get(slug) === launch) return slug;
      continue;
    }
    if (launch.gameplayClients && managedTitles.has(slug)) {
      // A different RetroArch session can outlive the game we launched.
      const expected = require("../retroArchNetplay").getNetplayConfig(slug);
      if (!expected || launch.managedRom?.core !== expected.core ||
          launch.managedRom.file !== expected.romFile || launch.child?.exitCode !== null ||
          launch.child.signalCode != null) continue;
    }
    if (launch.gameplayClients && !matchesClient(launch.gameplayClients, launch.executable)) continue;
    return slug;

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

// tasklist accepts an image name. The window helper requires the full path
// and independently checks for one matching live window owner. Never focus
// the bootstrapper when the reviewed client lives somewhere else.
function gameplayWindowPath(executable, image) {
  const path = require("node:path");
  if (typeof executable !== "string" || !path.isAbsolute(executable) || !/\.exe$/i.test(executable)) return null;
  if (!image || matchesClient([image], executable)) return executable;
  if (typeof image !== "string" || !/^[\w][\w .'-]{0,115}\.exe$/i.test(image)) return null;
  const dir = path.dirname(executable);
  if (dir === path.parse(dir).root) return null;
  const client = path.join(dir, image);
  try {
    return require("node:fs").lstatSync(client).isFile() ? client : null;
  } catch { return null; }
}

function createStorePresence(notify) {
  const sessions = new Map();
  return {
    current: () => sessions.values().next().value || null,
    watch(slug, clients, exe) {
      if (managedTitles.has(slug) || !matchesClient(clients, exe)) return null;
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

module.exports = { clientTargets, confirmedStoreProcess, gameImages, gameplayWindowPath, presenceGame, presenceFields, matchesClient, createStorePresence };
