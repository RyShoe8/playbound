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

function gameImages(slug, clients) {
  const image = handoffs.get(slug);
  if (image && matchesClient(clients, image)) return [image];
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
    const [image] = gameImages(slug, launch.gameplayClients);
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

module.exports = { clientTargets, confirmedStoreProcess, gameImages, presenceGame, presenceFields, matchesClient, createStorePresence };
