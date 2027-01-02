import { firestormRooms } from "./firestormRooms.js";
import { provisionPrivateMaster, provisionableMaster, prepareVolume, inventoryProbe, volumeIsCold, openRentalVolume, rentalVolumeIsCold, rentalVolumes } from "./provisionPrivateMaster.js";
import { createInstallationCache, createPreloader, releasableInstallations, volumeGame } from "./installationCache.js";
import { createInstallProgress } from "./installProgress.js";
import { runtimeLaunchMode } from "./runtimeLaunchMode.js";
import { supportsCustomerIdentity } from "./customerIdentityProfiles.js";
/**
 * PlayBound game-host agent â€” run on the public VPS.
 *
 * Env (see /etc/playbound-game-host.env):
 *   GAME_HOST_SECRET     shared with Vercel
 *   GAME_HOST_PUBLIC_IP  this box's public IPv4
 *   GAME_HOST_PORT       HTTP listen (default 8741)
 *   GAME_HOST_GAMES_DIR  dedicated binaries (default /opt/playbound-host/games)
 *   GAME_HOST_IDLE_MS    auto-stop idle rooms (default 4h)
 */

import { isAgentGetPath } from "./agentRoutes.js";
import { pollHedgewars } from "./masterHedgewars.js";
import http from "node:http";
import net from "node:net";
import dgram from "node:dgram";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import {managedTestOptions, spacemenTestToken} from "./managedRooms.js";
import { isPartyRental } from "./partyRentals.js";
import path from "node:path";
import {verifiedRoutes,observeRoute} from "./campaignRouteRooms.js";
import {duelControl,duelLaunch,observeDuel,openDuels} from "./campaignDuels.js";
import {mindustryInput} from "./campaignCoop.js";
import {campaignEndpoint,prepareMission} from "./campaignRooms.js";
import { worldRooms, worldMemoryError } from "./worldRooms.js";
import fs from "node:fs";
import { createRequire } from "node:module";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, rename, rm, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable, Transform } from "node:stream";
import { generateRconPassword, isRconAuthFailure, rconStillLoading, sendRoomRcon } from "./rcon.js";
import { shouldRestartRoom, MAX_RESTARTS } from "./roomRestart.js";
import {
  resolveRecipe,
  listInstalled,
  listGameHostStatus,
  missingDedicatedBinaryMessage,
  acceptedSettingsFor,
  recipes,
} from "./recipes.js";
import { INSTALLATION_TARGETS, installationDependencies } from "./installationTargets.js";
import { binaryVolume } from "./volumeLinks.js";
import { archivedBytes, remainingBytes, restoreMaster } from "./coldMasterCache.js";
import { canEnsure, ensureGame, ensureMissingGames, listEnsureableSlugs } from "./ensureGame.js";
import { ET_SLUG, verifyEtLegacyReady } from "./etLegacyInstall.js";
import { collectMetrics } from "./metrics.js";
import { installationRevision } from "./recipes.js";
import { getLastSpawnTests, recordSpawnTest } from "./spawnTests.js";
import { getCachedGameVersions } from "./gameVersions.js";
import { createStartCoordinator } from "./startLock.js";
import { httpsGetStream } from "./downloadStream.js";
import { createS3ArchiveJobs } from "./s3ArchiveJobs.js";
import { resolveModdbPackage } from "./moddbResolve.js";
import { createManagedConsoleInput, hasManagedConsole, consoleIdentity, writeManagedConsole, createManagedRegistry, createManagedJobs, createPartyRegistry, isSameProcess, processIdentity, processGroupMembers, rehydrateManagedRoom, recoveredManagedRoomExited, missingManagedRuntimeReason } from "./managedRegistry.js";
import { processMetrics } from "./processMetrics.js";
import { createPortReservations, isLinuxPortBound, startupReadyTimeout } from "./portReadiness.js";
import { closeIdleRooms } from "./idleRooms.js";
import { watchFrozenRooms } from "./frozenRooms.js";
import { LOCAL_QUERY_GAMES, queryRoomOccupancy } from "./playerQueries.js";
import { spawnRimworld, sendRimworldCommand, queryRimworldBrowser } from "./rimworldControl.js";
import { validAnivEnvelope, spawnAniv, waitForAniv, anivStatus, queryAnivLogs, retainAnivLogs } from "./anivControl.js";
import { isWorldBackupGame, OFFLINE_BACKUP_GAMES } from "./dedicatedDataBackups.js";
import { runWorldBackup, runIsolatedWorldBackup, runIsolatedFileOperation } from "./worldBackupRunner.js";
import { manageDedicatedFiles } from "./dedicatedFiles.js";
import { deleteSavedWorldFolders, validSavedWorldId } from "./savedWorldFolders.js";
import { createInstallationCoordinator } from "./installationJobs.js";
import { createDailyInstallationUpdates } from "./dailyInstallationUpdates.js";
import { createInstallationFailureReporter } from "./installationFailureReports.js";
import { gameEnvironment } from "./gameEnvironment.js";
import { privateSourceBinary, customerIsolationLaunch, validateCustomerPreparation, CUSTOMER_ISOLATION_GAMES } from "./customerIsolation.js";
import { customerResourceLimits } from "./customerResourceLimits.js";
import { spawnCustomerRuntime, resourceScope, stopIdentityRuntime, identityRuntimeHealthy } from "./customerRuntime.js";
import { readCapturedLogFile, managedLogFiles, retainManagedLogs, logSecretValues, redactLogLine } from "./managedLogs.js";
import { captureRvglLobby, sendRvglLobbyInput, sharedRvglLobbyAvailable, privateRvglLobby, privateRvglLobbyAvailable } from "./rvglDisplay.js";

const require = createRequire(import.meta.url);
const { injectPlayboundAdmin, listTes3mpAccounts, claimTes3mpAdmin, requestTes3mpSetHour, requestTes3mpCommand } = require(
  "./tes3mp/injectPlayboundAdmin.cjs"
);

import { fixedRecipe } from "./forgeControl.js";
import { factorioOccupancy, sendFactorioCommand } from "./factorioConsole.js";
import { privateRoomScope } from "./privateRoomScope.js";
import { loadPrivateFleet } from "./privateFleet.js";
const forgeMode = ["--forge-local", "--forge-qualify"].includes(process.argv[2]);
if (forgeMode) process.env.GAME_HOST_STATE_DIR = "/var/lib/playbound-forge/state";
const roomScope = forgeMode ? null : privateRoomScope(process.env);
const privateFleet = forgeMode ? null : loadPrivateFleet(process.env);
const SECRET = forgeMode ? crypto.randomBytes(32).toString("hex") : process.env.GAME_HOST_SECRET || "";
const PUBLIC_IP = process.env.GAME_HOST_PUBLIC_IP || "";
const PORT = Number(process.env.GAME_HOST_PORT || 8741);
const BIND_ADDRESS = process.env.GAME_HOST_BIND_ADDRESS || "0.0.0.0";

const IDLE_MS = Number(process.env.GAME_HOST_IDLE_MS || 4 * 60 * 60 * 1000);
const MIRROR_ARCHIVE_DIR = process.env.MIRROR_ARCHIVE_DIR || "/opt/playbound-host/archive";
const MIRROR_ARCHIVE_MAX_BYTES = Number(process.env.MIRROR_ARCHIVE_MAX_BYTES || 20 * 1024 * 1024 * 1024);
const GAMES_ROOT = process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games";
const MANAGED_LOG_DIR = process.env.GAME_HOST_MANAGED_LOG_DIR || "/var/lib/playbound-host/managed-logs";

if (!SECRET) {
  console.error("GAME_HOST_SECRET is required");
  process.exit(1);
}

/** @type {Map<string, Room>} */
import { hunterLogin } from "./frontier.js";
import { createNetwork } from "./roomNetwork.js";
const rooms = new Map();
const roomNetwork = createNetwork(rooms);
/** partyId â†’ roomId */
const byParty = new Map();
/** communityServerId â†’ roomId; independent of Party. */
const byManaged = new Map();
const managedJobs = createManagedJobs();
let shuttingDown = false;
const managedRegistry = createManagedRegistry();
const partyRegistry = createPartyRegistry();
/** `${slug}:${port}` */
const portReservations = createPortReservations(isOsPortFree);
const startCoordinator = createStartCoordinator({
  occupiedCount: () => rooms.size,
});
const installationUpdates = createInstallationCoordinator({
  stateDir: process.env.GAME_HOST_STATE_DIR || "/var/lib/playbound-host/state",
  gamesRoot: GAMES_ROOT,
  rooms: () => rooms.values(),
  gameSlugs: () => Object.keys(recipes),
});
const installationCache = createInstallationCache({
  stateDir: process.env.GAME_HOST_STATE_DIR || "/var/lib/playbound-host/state",
  runningSlugs: () => [...rooms.values()].filter((room) => !room.testSpawn).map((room) => room.gameSlug),
});
const installProgress = createInstallProgress({
  stateDir: process.env.GAME_HOST_STATE_DIR || "/var/lib/playbound-host/state",
});
const preloader = createPreloader({
  isCold: hasArchivedFiles,
  isWanted: (slug) => installationCache.holds().some((hold) => hold.slug === slug),
  async warm(gameSlug) {
    // Count as a pending start, so cleanup and updates leave these files alone.
    const release = installationUpdates.beginStart(gameSlug);
    try { await prepareInstallation(gameSlug); } finally { release(); }
  },
});

/** Bytes to fetch from the private archive before this shared installation can run. */
function installationDownload(gameSlug) {
  const local = installationDependencies(gameSlug).reduce((sum, key) => sum + archivedBytes(GAMES_ROOT, key), 0);
  const master = !inventoryProbe()(recipes[gameSlug]?.binaries) && !fs.lstatSync(path.join(GAMES_ROOT, gameSlug), { throwIfNoEntry: false }) && provisionableMaster(gameSlug);
  return local + (master ? master.bytes || 1 : 0);
}

/** Answers from markers and names only. It never opens an on-demand installation. */
function hasArchivedFiles(gameSlug) {
  if (!Object.hasOwn(recipes, gameSlug)) return false;
  return installationDownload(gameSlug) > 0 || volumeIsCold(recipes[gameSlug].binaries);
}

/**
 * Bring a game's shared files back from the private archive. Room starts,
 * startup tests and preloading are the only callers.
 * Returns the volume revision for games that run from a published volume.
 */
async function prepareInstallation(gameSlug) {
  await installationCache.makeRoom(installationDownload(gameSlug), {
    free: () => { const disk = fs.statfsSync(GAMES_ROOT); return disk.bavail * disk.bsize; },
  });
  for (const dependency of installationDependencies(gameSlug)) await restoreMaster(GAMES_ROOT, dependency);
  const volume = await prepareVolume(gameSlug, recipes[gameSlug]?.binaries);
  if (!volume) await provisionPrivateMaster(GAMES_ROOT, gameSlug);
  return volume;
}

/** Follow the downloads and loading of one server start. Reads names and markers only. */
function trackInstall(id, gameSlug, volumes, ownFiles) {
  try { return beginInstall(id, gameSlug, volumes, ownFiles); }
  catch (error) { console.warn("Install progress is unavailable for this start:", error?.message || error); }
}
function beginInstall(id, gameSlug, volumes, ownFiles) {
  // A server with its own published files never restores the shared installation.
  if (ownFiles) return installProgress.begin(id, { gameSlug, volumes: volumes.filter((name) => rentalVolumeIsCold(name)) });
  const keys = installationDependencies(gameSlug);
  const shared = volumeIsCold(recipes[gameSlug]?.binaries) ? [binaryVolume(recipes[gameSlug].binaries[0])].filter(Boolean) : [];
  const folder = path.join(GAMES_ROOT, gameSlug);
  const total = forgeMode ? 0 : installationDownload(gameSlug);
  const files = keys.reduce((sum, key) => sum + archivedBytes(GAMES_ROOT, key), 0);
  return installProgress.begin(id, {
    gameSlug,
    local: {
      total,
      remaining: () => keys.reduce((sum, key) => sum + remainingBytes(GAMES_ROOT, key), 0) + (fs.lstatSync(folder, { throwIfNoEntry: false }) ? 0 : total - files),
    },
    volumes: forgeMode ? [] : [...new Set([...shared, ...volumes.filter((name) => rentalVolumeIsCold(name))])],
  });
}
const dailyInstallationUpdates = createDailyInstallationUpdates({
  checkPending: true,
  stateDir: process.env.GAME_HOST_STATE_DIR || "/var/lib/playbound-host/state",
  coordinator: installationUpdates,
});
const installationFailureReporter = createInstallationFailureReporter({
  stateDir: process.env.GAME_HOST_STATE_DIR || "/var/lib/playbound-host/state",
  secret: SECRET, site: process.env.PLAYBOUND_SITE_URL || "https://playbound.club",
});
/** relative archive path â†’ in-flight/completed transfer state for this agent lifetime. */
const archiveJobs = new Map();
/** Relative archive path â†’ S3 upload progress for the admin archive action. */
const s3ArchiveJobs = createS3ArchiveJobs();

/** Update an in-flight archive job's byte progress (polled by GET /mirror/archive). */
function setArchiveProgress(relativePath, patch) {
  const job = archiveJobs.get(relativePath);
  if (!job || job.status !== "uploading") return;
  Object.assign(job, patch);
}

function progressCounter(relativePath, startingBytes) {
  let received = Number(startingBytes) || 0;
  setArchiveProgress(relativePath, { bytesReceived: received });
  return new Transform({
    transform(chunk, _enc, cb) {
      received += chunk.length;
      setArchiveProgress(relativePath, { bytesReceived: received });
      cb(null, chunk);
    },
  });
}

/**
 * @typedef {{
 *   roomId: string,
 *   partyId: string,
 *   gameSlug: string,
 *   name: string,
 *   host: string,
 *   port: number,
 *   pid: number | null,
 *   child: import("node:child_process").ChildProcess | null,
 *   createdAt: number,
 * }} Room
 */

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(data),
  });
  res.end(data);
}

function authorized(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || token.length !== SECRET.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(SECRET));
}

function readBody(req, maxBytes = 64_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("invalid json"));
      }
    });
    req.on("error", reject);
  });
}

function archivePath(relativePath) {
  const raw = String(relativePath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!raw || raw.split("/").some((part) => !part || part === "." || part === "..")) return null;
  const root = path.resolve(MIRROR_ARCHIVE_DIR);
  const target = path.resolve(root, raw);
  return target.startsWith(`${root}${path.sep}`) ? target : null;
}

function archiveContentType(file) {
  const lower = file.toLowerCase();
  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".7z")) return "application/x-7z-compressed";
  if (lower.endsWith(".exe")) return "application/vnd.microsoft.portable-executable";
  if (lower.endsWith(".msi")) return "application/x-msi";
  return "application/octet-stream";
}

/** Public download surface for archives that have already been written under
 * MIRROR_ARCHIVE_DIR. Management endpoints remain Bearer-authenticated below.
 * Byte ranges are essential for Electron download resume support. */
async function serveArchivedFile(req, res, encodedPath) {
  let relativePath;
  try {
    relativePath = decodeURIComponent(encodedPath);
  } catch {
    json(res, 400, { error: "Invalid archive path" });
    return;
  }
  const target = archivePath(relativePath);
  if (!target) {
    json(res, 404, { error: "Not found" });
    return;
  }
  let file;
  try {
    file = await stat(target);
  } catch {
    json(res, 404, { error: "Not found" });
    return;
  }
  if (!file.isFile()) {
    json(res, 404, { error: "Not found" });
    return;
  }

  const size = file.size;
  const range = req.headers.range;
  const headers = {
    "content-type": archiveContentType(target),
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=31536000, immutable",
    "content-disposition": `attachment; filename="${path.basename(target).replace(/["\\]/g, "")}"`,
    "x-content-type-options": "nosniff",
  };
  if (!range) {
    res.writeHead(200, { ...headers, "content-length": size });
    if (req.method !== "HEAD") createReadStream(target).pipe(res);
    else res.end();
    return;
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) {
    res.writeHead(416, { "content-range": `bytes */${size}` });
    res.end();
    return;
  }
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) {
    res.writeHead(416, { "content-range": `bytes */${size}` });
    res.end();
    return;
  }
  res.writeHead(206, {
    ...headers,
    "content-length": end - start + 1,
    "content-range": `bytes ${start}-${end}/${size}`,
  });
  if (req.method !== "HEAD") createReadStream(target, { start, end }).pipe(res);
  else res.end();
}

async function sha256File(file) {
  const hash = crypto.createHash("sha256");
  const stream = Readable.toWeb((await import("node:fs")).createReadStream(file));
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    hash.update(value);
  }
  return hash.digest("hex");
}

/** Resolves an itch.io game page to its direct pre-signed CDN download URL. */
async function resolveItchDownloadUrl(pageUrl) {
  try {
    const res = await fetch(pageUrl, {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const uploadMatches = [...html.matchAll(/data-upload_id=["'](\d+)["']/g)].map((m) => m[1]);
    if (!uploadMatches.length) return null;
    const uploadId = uploadMatches[0];
    const csrfMatch =
      html.match(/csrf_token["']?\s*[:=]\s*["']([^"']+)["']/i) ||
      html.match(/name=["']csrf_token["']\s+value=["']([^"']+)["']/i);
    const postRes = await fetch(
      `${pageUrl.replace(/\/+$/, "")}/file/${uploadId}?source=game_download`,
      {
        method: "POST",
        headers: {
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          cookie: res.headers.get("set-cookie") || "",
          "x-requested-with": "XMLHttpRequest",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: csrfMatch ? `csrf_token=${encodeURIComponent(csrfMatch[1])}` : "",
      }
    );
    if (!postRes.ok) return null;
    const json = await postRes.json();
    return json.url || null;
  } catch {
    return null;
  }
}

/**
 * Streams a GET over node:https, following redirects manually.
 *
 * fetch()'s res.body is a WHATWG ReadableStream, and Readable.fromWeb() â€”
 * the standard way to pipe it into a Node write stream â€” has a serious
 * performance bug on Node 20: converting a large fetch body this way pegs a
 * CPU core in pure userspace (confirmed with strace -c: ~0 syscall time
 * while the process sits at 100%+ CPU) and collapses effective throughput to
 * tens of KB/s regardless of real link speed. A 2GB archive that curl pulled
 * at 20+ MB/s took over an hour and still timed out through fetch(). Talking
 * to https directly hands back a real Node Readable with no adapter in the
 * way, so backpressure and the write stream work the way they're supposed to.
 */
/**
 * Resolves a SourceForge download or project URL to a direct CDN mirror URL.
 * Bypasses Cloudflare bot challenges by requesting with use_mirror=autoselect
 * and following to the final dl.sourceforge.net CDN mirror.
 */
async function resolveSourceForgeDownloadUrl(url) {
  try {
    let direct = String(url || "").trim();
    const match = direct.match(/sourceforge\.net\/projects\/([^/]+)\/files\/(.+?)(?:\/download)?(?:\?.*)?$/i);
    if (match) {
      const [, project, filePath] = match;
      direct = `https://downloads.sourceforge.net/project/${project}/${filePath}`;
    }
    const parsed = new URL(direct);
    if (!parsed.searchParams.has("use_mirror")) {
      parsed.searchParams.set("use_mirror", "autoselect");
    }
    const res = await fetch(parsed.toString(), {
      headers: { "User-Agent": "curl/8.4.0" },
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok && res.url && /dl\.sourceforge\.net/i.test(res.url)) {
      return res.url;
    }
    return res.ok ? res.url : parsed.toString();
  } catch {
    return null;
  }
}

async function archiveFromUrl({ url, relativePath, sha256, sizeBytes }, abortSignal = undefined) {
  const target = archivePath(relativePath);
  if (!target) return { error: "Invalid archive path" };
  let effectiveUrl = String(url || "").trim();
  if (/itch\.io/i.test(effectiveUrl)) {
    const resolved = await resolveItchDownloadUrl(effectiveUrl);
    if (resolved) effectiveUrl = resolved;
  } else if (/sourceforge\.net/i.test(effectiveUrl)) {
    const resolved = await resolveSourceForgeDownloadUrl(effectiveUrl);
    if (resolved) effectiveUrl = resolved;
  }
  let source;
  try {
    source = new URL(effectiveUrl);
  } catch {
    return { error: "Invalid archive URL" };
  }
  if (source.protocol !== "https:") return { error: "Archive URL must use HTTPS" };
  let parsedSizeBytes = Number(sizeBytes);
  if ((!Number.isFinite(parsedSizeBytes) || parsedSizeBytes <= 0) && source.hostname.toLowerCase() === "mirror.playbound.club") {
    let sourceRelative = "";
    try {
      sourceRelative = decodeURIComponent(source.pathname).replace(/^\/+/, "");
    } catch {
      sourceRelative = "";
    }
    const localSource = archivePath(sourceRelative);
    if (localSource) {
      try {
        const s = await stat(localSource);
        if (s.isFile()) parsedSizeBytes = s.size;
      } catch {
        /* proceed */
      }
    }
  }
  if (!Number.isFinite(parsedSizeBytes) || parsedSizeBytes <= 0 || parsedSizeBytes > MIRROR_ARCHIVE_MAX_BYTES) {
    return { error: "Archive size is invalid or exceeds the host limit" };
  }
  sizeBytes = parsedSizeBytes;

  const temp = `${target}.partial-${crypto.randomBytes(6).toString("hex")}`;
  setArchiveProgress(relativePath, {
    sizeBytes: Number(sizeBytes),
    bytesReceived: 0,
    tempPath: temp,
  });
  try {
    await mkdir(path.dirname(target), { recursive: true });
    /*
     * Some legacy catalog packages already live in this VPS archive under a
     * launcher-packages path. Archiving their artifact record used to fetch
     * mirror.playbound.club back through nginx and the public network, which
     * can 404/hairpin even though the source file is on this same disk.
     * HoloCure is one such package. Copy locally, but only after archivePath
     * applies the same traversal guard used for every target.
     */
    if (source.hostname.toLowerCase() === "mirror.playbound.club") {
      let sourceRelative = "";
      try {
        sourceRelative = decodeURIComponent(source.pathname).replace(/^\/+/, "");
      } catch {
        sourceRelative = "";
      }
      const localSource = archivePath(sourceRelative);
      if (localSource) {
        try {
          const sourceFile = await stat(localSource);
          if (sourceFile.isFile()) {
            const expectedSize = Number(sizeBytes) > 0 ? Number(sizeBytes) : sourceFile.size;
            if (path.resolve(localSource) !== path.resolve(target)) {
              await copyFile(localSource, temp);
            } else {
              const actual = sha256 ? await sha256File(localSource) : null;
              if (sourceFile.size !== expectedSize) {
                return { error: `Archive size mismatch (expected ${expectedSize}, got ${sourceFile.size})` };
              }
              if (sha256 && actual.toLowerCase() !== String(sha256).toLowerCase()) {
                return { error: "Archive checksum mismatch" };
              }
              setArchiveProgress(relativePath, { bytesReceived: sourceFile.size });
              return { ok: true, sizeBytes: sourceFile.size };
            }
            const copied = await stat(temp);
            if (copied.size !== expectedSize) {
              return { error: `Archive size mismatch (expected ${expectedSize}, got ${copied.size})` };
            }
            if (sha256) {
              const actual = await sha256File(temp);
              if (actual.toLowerCase() !== String(sha256).toLowerCase()) {
                return { error: "Archive checksum mismatch" };
              }
            }
            setArchiveProgress(relativePath, { bytesReceived: copied.size });
            await rename(temp, target);
            return { ok: true, sizeBytes: copied.size };
          }
        } catch (err) {
          if (err?.code !== "ENOENT") throw err;
          // Not actually present locally; retain the normal HTTPS fallback.
        }
      }
    }
    /*
     * A flat 1-hour ceiling was too tight: a 2GB GoldenEye installer took
     * ~50 minutes on this VPS's real link and a bigger artifact (up to
     * MIRROR_ARCHIVE_MAX_BYTES, 20GB by default) would never finish in an
     * hour at that throughput. All 3 attempts share one deadline, so a slow
     * first attempt can burn through it before a retry gets a real chance.
     * Scale the budget to size against a conservative 1 MB/s floor, still
     * capped so a genuinely hung connection doesn't hold the job forever.
     */
    const MIN_THROUGHPUT_BYTES_PER_SEC = 1024 * 1024;
    const MIN_TIMEOUT_MS = 60 * 60 * 1000;
    const MAX_TIMEOUT_MS = 8 * 60 * 60 * 1000;
    const timeoutMs = Math.round(
      Math.min(
        MAX_TIMEOUT_MS,
        Math.max(MIN_TIMEOUT_MS, (Number(sizeBytes) / MIN_THROUGHPUT_BYTES_PER_SEC) * 1000)
      )
    );
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = abortSignal ? AbortSignal.any([timeout, abortSignal]) : timeout;
    const maxAttempts = 3;
    let lastError = "Archive transfer terminated";

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        let received = 0;
        try {
          received = (await stat(temp)).size;
        } catch {
          /* First attempt, or a prior attempt did not create a partial file. */
        }
        console.log(`[archive] attempt ${attempt}/${maxAttempts} for ${relativePath} (resuming: ${received > 0 ? `${received} bytes` : "no"})`);
        const headers = received > 0 ? { Range: `bytes=${received}-` } : undefined;
        const { statusCode, headers: resHeaders, stream } = await httpsGetStream(source, { signal, headers });
        if (statusCode < 200 || statusCode >= 300) {
          stream.resume();
          throw new Error(`Archive download failed (${statusCode})`);
        }
        const resuming = received > 0 && statusCode === 206;
        // A source that ignores Range starts at zero. Replace the old partial
        // rather than appending a duplicate copy of the archive.
        if (received > 0 && !resuming) {
          await rm(temp, { force: true });
          received = 0;
        }
        const contentLength = Number(resHeaders["content-length"] || 0);
        if (contentLength && received + contentLength > MIRROR_ARCHIVE_MAX_BYTES) {
          throw new Error("Archive exceeds the host limit");
        }
        await pipeline(
          stream,
          progressCounter(relativePath, received),
          createWriteStream(temp, { flags: received > 0 ? "a" : "w" })
        );
        const file = await stat(temp);
        const expectedBytes = Number(sizeBytes);
        if (file.size !== expectedBytes) {
          if (contentLength > 0 && file.size === contentLength) {
            console.log(`[archive] size matches source content-length (${file.size} bytes), accepting`);
          } else {
            throw new Error(`Archive size mismatch (expected ${sizeBytes}, got ${file.size})`);
          }
        }
        if (sha256) {
          const actual = await sha256File(temp);
          if (actual.toLowerCase() !== String(sha256).toLowerCase()) {
            throw new Error("Archive checksum mismatch");
          }
        }
        await rename(temp, target);
        console.log(`[archive] verified & live: ${relativePath} (${file.size} bytes)`);
        return { ok: true, sizeBytes: file.size };
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Could not archive artifact";
        console.warn(`[archive] attempt ${attempt} error for ${relativePath}:`, lastError);
        if (abortSignal?.aborted || attempt === maxAttempts) break;
      }
    }
    return { error: `${lastError} after ${maxAttempts} attempts` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not archive artifact" };
  } finally {
    await rm(temp, { force: true }).catch(() => {});
  }
}

async function archiveStatus(relativePath) {
  const target = archivePath(relativePath);
  if (!target) return { error: "Invalid archive path" };
  const job = archiveJobs.get(relativePath);
  if (job?.status === "uploading") {
    let bytesReceived = Number(job.bytesReceived) || 0;
    if (job.tempPath) {
      try {
        bytesReceived = Math.max(bytesReceived, (await stat(job.tempPath)).size);
      } catch {
        /* partial not created yet */
      }
    }
    return {
      status: "uploading",
      bytesReceived,
      sizeBytes: Number(job.sizeBytes) > 0 ? Number(job.sizeBytes) : undefined,
    };
  }
  if (job?.status === "failed") return { status: "missing", error: job.error || "Archive transfer failed" };
  try {
    const file = await stat(target);
    return { status: "verified", sizeBytes: file.size };
  } catch (err) {
    if (err?.code === "ENOENT") return { status: "missing" };
    return { error: err instanceof Error ? err.message : "Could not inspect archive" };
  }
}

async function queueArchive(input) {
  const target = archivePath(input?.relativePath);
  if (!target) return { error: "Invalid archive path" };
  const existing = await archiveStatus(input.relativePath);
  if (existing.error || existing.status === "missing") {
    archiveJobs.delete(input.relativePath);
  }
  if (existing.status === "verified") return existing;
  if (existing.status === "uploading") {
    if (input.force) {
      archiveJobs.get(input.relativePath)?.controller?.abort();
      archiveJobs.delete(input.relativePath);
    } else {
      return existing;
    }
  }

  const controller = new AbortController();
  archiveJobs.set(input.relativePath, {
    status: "uploading",
    controller,
    sizeBytes: Number(input?.sizeBytes) || 0,
    bytesReceived: 0,
    tempPath: null,
  });
  console.log(`[archive] queuing ${input.relativePath} from ${input.url}`);
  void archiveFromUrl(input, controller.signal).then((result) => {
    archiveJobs.set(input.relativePath, result.error
      ? { status: "failed", error: result.error }
      : { status: "verified", sizeBytes: result.sizeBytes });
  });
  return { status: "uploading", bytesReceived: 0, sizeBytes: Number(input?.sizeBytes) || undefined };
}

async function deleteArchivedFile(relativePath) {
  const target = archivePath(relativePath);
  if (!target) return { error: "Invalid archive path" };
  try {
    archiveJobs.get(relativePath)?.controller?.abort();
    archiveJobs.delete(relativePath);
    await rm(target, { force: true });
    return { ok: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not delete archived file" };
  }
}

async function queueS3Archive(input) {
  const relativePath = input?.relativePath;
  if (!archivePath(relativePath) ||
      (!["games/", "launcher-packages/", "artifacts/"].some((prefix) => relativePath.startsWith(prefix)))) {
    return { error: "Invalid S3 archive path" };
  }
  const sizeBytes = Number(input?.sizeBytes);
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > MIRROR_ARCHIVE_MAX_BYTES ||
      typeof input?.url !== "string" || !input.url.startsWith("https://")) {
    return { error: "Invalid S3 archive source or size" };
  }
  return s3ArchiveJobs.queue({ relativePath, url: input.url, sizeBytes, sha256: input.sha256 || null });
}

function s3ArchiveStatus(relativePath) {
  if (!archivePath(relativePath)) return { error: "Invalid S3 archive path" };
  return s3ArchiveJobs.status(relativePath);
}

function probeTcpPort(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen(port, "0.0.0.0", () => {
      server.close(() => resolve(true));
    });
  });
}

function probeUdpPort(port) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket("udp4");
    sock.unref();
    sock.once("error", () => {
      try {
        sock.close();
      } catch {
        /* ignore */
      }
      resolve(false);
    });
    sock.bind(port, "0.0.0.0", () => {
      sock.close(() => resolve(true));
    });
  });
}

/** True when the OS will let us bind this port for the recipe's protocol. */
async function isOsPortFree(port, protocol) {
  // A Linux bind probe can race the game even before spawn (UDP socket close is
  // asynchronous). /proc is read-only and covers allocation and readiness.
  if (process.platform === "linux") return !isLinuxPortBound(port, protocol);
  const needTcp = protocol === "tcp" || protocol === "both" || !protocol;
  const needUdp = protocol === "udp" || protocol === "both";
  if (needTcp && !(await probeTcpPort(port))) return false;
  if (needUdp && !(await probeUdpPort(port))) return false;
  return true;
}

/** Wait until the spawned game server has actually claimed its listen port. */
async function waitForServerPort(port, protocol, child, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) return false;
    if (!(await isOsPortFree(port, protocol))) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

function stopRoom(room) {
  if (!room) return 0;
  roomNetwork.close(room);
  const pid = room.child?.pid || room.pid;
  const unixIdentity = Boolean(room.identityProfile);
  if (unixIdentity) room.stopPromise = stopIdentityRuntime({ ...room, pid });
  const shutdownRecipe = recipes[room.gameSlug];
  let graceful = Boolean(room.child?.stdin?.writable && shutdownRecipe?.shutdownCommand);
  let shutdownWaitMs = 0;
  // A recovered room has no ChildProcess handle. Never signal a reused PID.
  if (pid && room.processIdentity && isSameProcess(pid, room.processIdentity)) {
    if (unixIdentity) try { process.kill(pid, "SIGTERM"); } catch { /* Root stop still confirms the whole scope. */ }
    const members = processGroupMembers(pid, { includeDescendants: room.gameSlug === "bombsquad" && !unixIdentity });
    try {
      if (graceful) room.child.stdin.write(shutdownRecipe.shutdownCommand);
      else if (shutdownRecipe?.shutdownCommand) graceful = writeManagedConsole(room, shutdownRecipe.shutdownCommand);
    } catch {
      // Fall back to the normal signal path if the console pipe has closed.
      graceful = false;
    }
    if (!graceful && !unixIdentity) {
      const signal = shutdownRecipe?.shutdownSignal || "SIGTERM";
      // Only signal a group when this room owns it.
      const ownsGroup = members.some((member) => member.pid === pid);
      for (const member of members) {
        if (!member.inGroup && isSameProcess(member.pid, member.identity)) {
          try { process.kill(member.pid, signal); } catch { /* already exited */ }
        }
      }
      try {
        process.kill(ownsGroup ? -pid : pid, signal);
      } catch {
        try { room.child?.kill(signal); } catch { /* already exited */ }
      }
    }

    // Bound a console save/quit, or force a non-console process down quickly.
    shutdownWaitMs = unixIdentity ? 3000 : graceful ? (Number(shutdownRecipe.shutdownGraceMs) || 20_000) : (Number(shutdownRecipe?.shutdownSignalGraceMs) || 500);
    setTimeout(() => {
      for (const member of members.length ? members : [{ pid, identity: room.processIdentity }]) {
        if (!isSameProcess(member.pid, member.identity)) continue;
        try { process.kill(member.pid, "SIGKILL"); } catch { /* already dead */ }
      }
    }, shutdownWaitMs).unref();
  }
  if (room.gameSlug === "star-wars-jedi-knight-ii") recipes[room.gameSlug]?.cleanup(room.port,room.cwd);
  portReservations.release(room.gameSlug, room.port);
  roomNetwork.close(room);
  rooms.delete(room.roomId);
  if (room.communityServerId) {
    if (byManaged.get(room.communityServerId) === room.roomId) byManaged.delete(room.communityServerId);
    managedJobs.set(room.communityServerId, { status: "stopped", at: Date.now(), ...(managedJobs.get(room.communityServerId)?.canceled ? {canceled:true} : {}) });
    persistManagedRooms();
  } else {
    if (byParty.get(room.partyId) === room.roomId) byParty.delete(room.partyId);
    persistPartyRooms();
  }
  return shutdownWaitMs;
}

async function stopManagedRoom(room) {
  const pid = room.pid;
  const identity = room.processIdentity;
  await roomNetwork.close(room);
  const save = recipes[room.gameSlug]?.saveBeforeManagedStop;
  if (save && isSameProcess(pid, identity)) {
    try { await save(room); }
    catch {
      await roomNetwork.open(room).catch(()=>{});
      return { status: 503, error: "World save unconfirmed. The server is still running. Retry the stop." };
    }
  }
  const stopWaitMs = stopRoom(room);
  if (room.stopPromise && !(await room.stopPromise)) {
    return { status: 500, error: "Customer runtime scope did not confirm shutdown" };
  }
  if (!(await waitForStoppedRoom(pid, identity, stopWaitMs + 750))) {
    return { status: 500, error: "Managed process did not stop; inspect the host before retrying" };
  }
}

async function waitForStoppedRoom(pid, identity, timeoutMs = 650) {
  if (!pid || !identity) return true;
  const deadline = Date.now() + timeoutMs;
  do {
    if (!isSameProcess(pid, identity)) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  } while (Date.now() < deadline);
  return !isSameProcess(pid, identity);
}

function roomMetrics(room) {
  if (room.gameSlug !== "aneurism-iv") return processMetrics(room.pid);
  const status = anivStatus(room);
  return status && isSameProcess(status.gamePid, status.gameIdentity)
    ? processMetrics(status.gamePid) : {available:false};
}

// Keep CPU deltas local and short. A first read after a 15-minute gap mixes
// startup and live play into one misleading "idle" observation.
setInterval(() => {
  for (const room of rooms.values()) if (room.communityServerId) roomMetrics(room);
}, 10_000).unref();

function persistPartyRooms() {
  partyRegistry.write([...rooms.values()].filter((r) => !r.communityServerId).map((r) => ({
    roomId: r.roomId, partyId: r.partyId, pid: r.pid, identity: r.processIdentity,
  })));
}

function stopOrphanedPartyRooms() {
  for (const saved of partyRegistry.read()) {
    if (!isSameProcess(saved.pid, saved.identity)) continue;
    try { process.kill(saved.pid, "SIGTERM"); } catch { /* already exited */ }
    setTimeout(() => {
      if (isSameProcess(saved.pid, saved.identity)) {
        try { process.kill(saved.pid, "SIGKILL"); } catch { /* already exited */ }
      }
    }, 1000).unref();
  }
  partyRegistry.write([]);
}

function persistManagedRooms() {
  managedRegistry.write([...rooms.values()].filter((r) => r.communityServerId).map((r) => ({
    roomId: r.roomId, communityServerId: r.communityServerId, gameSlug: r.gameSlug,
    editionSlug: r.editionSlug || null, name: r.name, host: r.host, port: r.port,
    pid: r.pid, identity: r.processIdentity, createdAt: r.createdAt,
    processStartedAt: r.processStartedAt, settings: r.settings, consoleIdentity: r.consoleIdentity,
    customerOwned: Boolean(r.customerOwned),
    isolationProfile: r.isolationProfile || null,
    resourceScope: r.resourceScope || null,
    resourceLimits: r.resourceLimits || null,
    identityProfile: r.identityProfile || null,
    networkProfile: r.networkProfile || null,
    rcon: r.rcon, rconPassword: r.rconPassword, cwd: r.cwd || null,
  })));
}

async function recoverManagedRooms() {
  for (const saved of managedRegistry.read()) {
    const failure = Boolean(saved.identityProfile) && !(await identityRuntimeHealthy({ ...saved, processIdentity: saved.identity }))
      ? "Customer identity runtime could not be verified after agent restart"
      : !isSameProcess(saved.pid, saved.identity)
      ? missingManagedRuntimeReason(saved.identity, processIdentity(process.pid))
      // The verified supervisor owns a namespace, not a host game port.
      // Preserve it during startup or temporary Steam outages as well.
      : saved.gameSlug === "aneurism-iv" ? null
      : await isOsPortFree(saved.port, recipes[saved.gameSlug]?.protocol)
        ? "Managed runtime was running but its game port was not bound when the game-host agent restarted"
        : null;
    if (failure) {
      console.warn(`[${saved.gameSlug}:${saved.port}] ${failure}`);
      managedJobs.set(saved.communityServerId, { status: "failed", error: failure, at: Date.now() });
      continue;
    }
    const room = rehydrateManagedRoom(saved);
    // Rooms saved before cwd was persisted: recompute it the way the spawn
    // did (managed rooms use the community server id as their party id).
    // TES3MP's player count and admin tools read files under it.
    if (!room.cwd && typeof recipes[room.gameSlug]?.cwd === "function") {
      try {
        room.cwd = recipes[room.gameSlug].cwd(room.port, { managed: true, partyId: room.communityServerId, settings: room.settings });
      } catch { /* leave unset */ }
    }
    rooms.set(room.roomId, room);
    byManaged.set(room.communityServerId, room.roomId);
    if (room.gameSlug === "aneurism-iv") {
      managedJobs.set(room.communityServerId, {
        status: anivStatus(room)?.ready === true ? "running" : "recovering",
        gameSlug: room.gameSlug, at: Date.now(),
      });
    }
    portReservations.recover(recipes[room.gameSlug], room.gameSlug, room.port);
  }
  persistManagedRooms();
}

function reapExitedManagedRooms() {
  for (const room of [...rooms.values()]) {
    // Spawned children have an exit handler. Recovered rooms have no ChildProcess
    // object after an agent restart, so their process must be checked explicitly.
    if (managedJobs.get(room.communityServerId)?.status === "pending" || !recoveredManagedRoomExited(room)) continue;
    const failure = "Managed runtime exited after the game-host agent recovered it";
    console.warn(`[${room.gameSlug}:${room.port}] ${failure}`);
    stopRoom(room);
    managedJobs.set(room.communityServerId, { status: "failed", error: failure, at: Date.now() });
  }
}

function sanitizeSaveKey(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}

async function startRoom(opts) {
  const key = opts.communityServerId ? `managed:${opts.communityServerId}` : `party:${opts.partyId || ""}`;
  return startCoordinator.withPartyLock(key, () => startRoomUnlocked(opts));
}

let pendingWorldMiB = 0;
async function startRoomUnlocked({ mission, gameSlug, partyId, communityServerId, name, editionSlug, mod, settings, leaderUsername, saveKey, customerOwned, resourceLimits, identityProfile, sealedToken, startingPark, testSpawn = false }) {
  if (shuttingDown) return { error: "Agent is shutting down" };
  if (gameSlug === "monster-hunter-frontier" && (!roomNetwork.enabled || !customerOwned || !communityServerId || partyId || identityProfile || testSpawn))
    return {error:"Frontier requires a network-managed rental"};
  if (identityProfile && gameSlug==="freedoom" && editionSlug!=="zandronum") return {error:"This isolated profile supports only the Zandronum edition"};
  if (identityProfile !== undefined && (!supportsCustomerIdentity(gameSlug) || identityProfile !== `${gameSlug}-unix-v1` || !customerOwned || !communityServerId)) return { error: "Unsupported customer identity handoff" };
  if (gameSlug === "aneurism-iv" && customerOwned &&
      (!/^[a-f0-9]{24}$/.test(communityServerId || "") || !validAnivEnvelope(sealedToken))) {
    return {error:"Private ANEURISM credentials required"};
  }
  if (customerOwned && CUSTOMER_ISOLATION_GAMES.includes(gameSlug)) {
    try { resourceLimits = customerResourceLimits(gameSlug, resourceLimits); }
    catch (error) { return { error: error.message }; }
  }
  const lookup = communityServerId ? byManaged : byParty;
  const ownerId = communityServerId || partyId;
  const existingId = lookup.get(ownerId);
  if (existingId && rooms.has(existingId)) {
    return { room: rooms.get(existingId) };
  }
  const updateBlock = installationUpdates.blockedReason(gameSlug);
  if (updateBlock) return { error: updateBlock };

  // Two live rooms on one persistent world would overwrite each other's saves.
  const cleanSaveKey = sanitizeSaveKey(saveKey);
  if (cleanSaveKey) {
    for (const other of rooms.values()) {
      if (other.gameSlug === gameSlug && other.saveKey === cleanSaveKey) {
        return { error: "This saved world is already running in another room" };
      }
    }
  }

  const worldMiB = customerOwned && Object.hasOwn(worldRooms, gameSlug) ? worldRooms[gameSlug].memoryMiB : 0;
  if (worldMiB) {
    const error = worldMemoryError(gameSlug, rooms.values(), pendingWorldMiB);
    if (error) return { error };
  }
  if (!startCoordinator.reserveCapacity()) {
    return { error: `Host is at capacity` };
  }
  lookup.set(ownerId, existingId || "pending");
  const releaseInstallation = installationUpdates.beginStart(gameSlug);

  pendingWorldMiB += worldMiB;
  // Customer servers run from their own published folders, not the shared installation.
  const volumes = customerOwned && identityProfile && !forgeMode ? rentalVolumes(gameSlug, volumeGame) : [];
  let install, failure = "The server did not start";
  try {
    if (!testSpawn) install = trackInstall(ownerId, gameSlug, volumes, Boolean(privateSourceBinary(gameSlug, { identityProfile, customerOwned, managed: Boolean(communityServerId) })));
    const result = await startRoomReserved({
      volumes, install,
      mission,
      gameSlug,
      partyId,
      communityServerId,
      name,
      editionSlug,
      mod,
      settings,
      leaderUsername,
      saveKey: cleanSaveKey,
      customerOwned: Boolean(customerOwned && communityServerId),
      resourceLimits,
      identityProfile, sealedToken, startingPark,
      testSpawn,
    });
    // Only real servers are demand. Startup tests are not.
    if (result.room && !testSpawn && !forgeMode) installationCache.used(gameSlug);
    failure = result.error;
    return result;
  } catch (error) {
    failure = error?.message || failure;
    throw error;
  } finally {
    install?.finish(failure);
    pendingWorldMiB -= worldMiB;
    releaseInstallation();
    startCoordinator.releaseCapacity();
    if (lookup.get(ownerId) === "pending") lookup.delete(ownerId);
  }
}

async function startRoomReserved({ mission, gameSlug, partyId, communityServerId, name, editionSlug, mod, settings, leaderUsername, saveKey, customerOwned, resourceLimits, identityProfile, sealedToken, startingPark, testSpawn = false, volumes = [], install }) {

  // Recipes use partyId as a filesystem namespace; managed IDs serve that
  // internal purpose without creating a Party or entering byParty.
  const roomCtx = { identityProfile, editionSlug, mod, partyId: partyId || communityServerId, managed: Boolean(communityServerId), customerOwned: Boolean(customerOwned && communityServerId), testSpawn, name, settings, leaderUsername, saveKey };
  for (const volume of volumes) {
    await openRentalVolume(volume);
    install?.volumeReady(volume);
  }
  const pinnedBinary = privateSourceBinary(gameSlug, roomCtx);
  if (gameSlug === "arma-3" && !pinnedBinary && (customerOwned || process.env.PLAYBOUND_ARMA3_STAGING !== "1")) {
    return { error: "Arma 3 requires a private managed rental." };
  }
  if (pinnedBinary) {
    const info = await fs.promises.lstat(pinnedBinary).catch(() => null);
    if (!info?.isFile() || info.uid !== 0 || info.nlink !== 1 || (info.mode & 0o7777) !== 0o555 ||
        await fs.promises.realpath(pinnedBinary) !== pinnedBinary) {
      return { error: "Private Source server files require verified publication on this host." };
    }
  } else if (!forgeMode) {
    await prepareInstallation(gameSlug);
  }
  install?.loading();
  let resolved = pinnedBinary ? {recipe: recipes[gameSlug], binary: pinnedBinary} : resolveRecipe(gameSlug, roomCtx);
  if (!resolved) return { error: `Game ${gameSlug} is not hostable` };

  if (gameSlug === ET_SLUG) {
    const gameDir = path.join(GAMES_ROOT, ET_SLUG);
    let check = await verifyEtLegacyReady(gameDir);
    if (!forgeMode && !check.ok && canEnsure(ET_SLUG)) {
      console.log(`[ensure] repairing ${ET_SLUG} before startRoom (${check.missing.join(", ")})`);
      const ensured = await ensureGame(ET_SLUG);
      if (!ensured.ok) {
        return { error: ensured.error || missingDedicatedBinaryMessage(gameSlug, resolved.recipe) };
      }
      check = await verifyEtLegacyReady(gameDir);
    }
    if (!check.ok) {
      return {
        error: `Wolfenstein ET is not ready to host (missing ${check.missing.join(", ")})`,
      };
    }
  }

  if (!forgeMode && !resolved.binary && canEnsure(gameSlug)) {
    console.log(`[ensure] auto-installing ${gameSlug} before startRoom`);
    const ensured = await ensureGame(gameSlug);
    if (!ensured.ok) {
      return {
        error:
          ensured.error ||
          missingDedicatedBinaryMessage(gameSlug, resolved.recipe, roomCtx),
      };
    }
    resolved = resolveRecipe(gameSlug, roomCtx);
  }
  let { recipe, binary } = resolved;
  // Legacy Veloren reads the shared fixed address. Only isolated rooms have a per-port RON.
  if (gameSlug === "veloren" && identityProfile !== "veloren-unix-v1") recipe = {...recipe, portEnd:14004, portStride:1, portSpan:1};
  if (!binary) {
    return { error: missingDedicatedBinaryMessage(gameSlug, recipe, roomCtx) };
  }

  let serverName = String(name || "PlayBound.club Party").trim();
  const existingNames = new Set(
    Array.from(rooms.values())
      .filter((r) => r.gameSlug === gameSlug)
      .map((r) => r.name)
  );
  if (existingNames.has(serverName)) {
    let i = 2;
    while (existingNames.has(`${serverName} #${i}`)) i++;
    serverName = `${serverName} #${i}`;
  }
  serverName = serverName.slice(0, 40);

  const ctx = {
    identityProfile,
    partyId: partyId || communityServerId,
    managed: Boolean(communityServerId),
    customerOwned: Boolean(customerOwned && communityServerId),
    testSpawn,
    name: serverName,
    editionSlug: editionSlug || "",
    // Explicit override for games where edition alone can't say which mod to
    // run â€” OpenRA's "official" edition is one client covering ra/cnc/d2k.
    mod: mod || "",
    settings: settings && typeof settings === "object" ? settings : {},
    /*
     * PlayBound username of the party leader. TES3MP uses it as the client
     * login name; prepareSpawn may promote that account to staffRank 2.
     */
    leaderUsername: typeof leaderUsername === "string" ? leaderUsername.trim() : "",
    // Persistent-world identity (party leader id); null for one-off rooms.
    saveKey: saveKey || null,
    /*
     * Generated here and kept here. The platform can ask this agent to run a
     * command on a room it owns, but never learns the password, so it cannot
     * administer a game server directly and a leaked platform token does not
     * become console access.
     */
    rconPassword: recipe.rcon || duelControl(mission) ? generateRconPassword() : null,
  };

  // A port can be occupied by something outside our own bookkeeping (a stale
  // process from a prior crash, a distro service squatting on the game's
  // default port, â€¦) that prepareSpawn's best-effort cleanup can't always
  // clear â€” e.g. a root-owned systemd unit this agent's unprivileged user
  // can't signal. Rather than surface that as a hard failure on the very
  // first port, retry across a few ports in the recipe's range.
  if (forgeMode) recipe = fixedRecipe(recipe, gameSlug, ctx.editionSlug);
  const maxAttempts = (testSpawn || forgeMode) ? 1 : Math.min(5, recipe.portEnd - recipe.portStart + 1);
  let lastError = `No free ports for ${gameSlug}`;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (gameSlug === "aneurism-iv" && communityServerId && managedJobs.get(communityServerId)?.status === "stopped") return {error:"ANEURISM startup was canceled"};
    const port = await portReservations.allocate(recipe, gameSlug);
    if (!port) return { error: lastError };
    const releaseAttempt = () => {
      if (gameSlug === "star-wars-jedi-knight-ii") recipe.cleanup(port);
      portReservations.release(gameSlug, port);
    };

    try {
      validateCustomerPreparation({ gameSlug, customerOwned: ctx.customerOwned, communityServerId, home: process.env.HOME || "/var/lib/playbound-host", identityProfile });
    } catch {
      releaseAttempt();
      return { error: "Customer runtime data paths could not be validated. The server was not prepared or launched." };
    }

    if (recipe.prepareSpawn && !(identityProfile && ["openttd","luanti","hurry-curry","xonotic","wolfenstein-enemy-territory","medal-of-honor-allied-assault","freedoom","freeciv","warzone-2100","hypersomnia","terraria","factorio","unvanquished","openra","openhv","earth-2140-trilogy","rimworld-together","space-station-14","triplea","necesse","veloren","barotrauma","dont-starve-together","morrowind","team-fortress-2","counter-strike-2","trackmania","unturned","bombsquad","counter-strike-source","open-fortress","goldeneye-source","deus-ex-goty-edition","battlefield-1942-anthology","core-keeper","re-volt-rvgl","arma-cold-war-assault-remastered"].includes(gameSlug))) {
      try {
        await recipe.prepareSpawn(port, ctx);
      } catch (err) {
        releaseAttempt();
        const message = err instanceof Error ? err.message : String(err);
        lastError = `Could not prepare ${gameSlug} server directory: ${message}`;
        continue;
      }
    }

    // A few engines require their config beside the executable. Preparation
    // creates a private runtime copy; resolve it only after that copy exists.
    const hostHome = process.env.HOME || "/var/lib/playbound-host";
    let args, spawnEnv, cwd;
    try {
      if (!pinnedBinary && recipe.resolveBinary) binary = resolveRecipe(gameSlug, ctx)?.binary || binary;

      args = recipe.args(port, ctx, binary);
      if (mission) args = prepareMission(mission,args);
      spawnEnv = gameEnvironment(process.env, {
        HOME: hostHome,
        ...(typeof recipe.spawnEnv === "function" ? recipe.spawnEnv(port, ctx) : {}),
      });
      if (mission) ({ binary, env: spawnEnv } = duelLaunch(mission, { binary, env: spawnEnv }, GAMES_ROOT));
      cwd = ["mindustry-unix-v1","hurry-curry-unix-v1","assaultcube-unix-v1","xonotic-unix-v1","wolfenstein-enemy-territory-unix-v1","medal-of-honor-allied-assault-unix-v1","freedoom-unix-v1","freeciv-unix-v1","warzone-2100-unix-v1","hypersomnia-unix-v1","terraria-unix-v1","factorio-unix-v1","unvanquished-unix-v1","openra-unix-v1","openhv-unix-v1","earth-2140-trilogy-unix-v1","rimworld-together-unix-v1","space-station-14-unix-v1","triplea-unix-v1","necesse-unix-v1","veloren-unix-v1","barotrauma-unix-v1","dont-starve-together-unix-v1","morrowind-unix-v1","team-fortress-2-unix-v1","counter-strike-2-unix-v1","trackmania-unix-v1","unturned-unix-v1","bombsquad-unix-v1","counter-strike-source-unix-v1","open-fortress-unix-v1","goldeneye-source-unix-v1","deus-ex-goty-edition-unix-v1","battlefield-1942-anthology-unix-v1","core-keeper-unix-v1","re-volt-rvgl-unix-v1","arma-cold-war-assault-remastered-unix-v1"].includes(identityProfile) ? "/" :
        typeof recipe.cwd === "function"
          ? recipe.cwd(port, ctx)
          : recipe.cwd || path.dirname(binary);
    } catch (error) {
      releaseAttempt();
      throw error;
    }
    if (shuttingDown || (gameSlug === "aneurism-iv" && managedJobs.get(communityServerId)?.canceled)) {
      releaseAttempt();
      return { error: "Agent is shutting down or startup was canceled" };
    }
    let isolated;
    try {
      isolated = customerIsolationLaunch({ gameSlug, customerOwned: ctx.customerOwned, communityServerId, binary, args, home: hostHome, resourceLimits, identityProfile, settings: ctx.settings, startupPort:port, serverName:ctx.name, rconPassword:ctx.rconPassword, editionSlug:ctx.editionSlug, mod:ctx.mod });
      if (gameSlug === "openrct2" && isolated?.identityRuntime) {
        if (typeof startingPark !== "string" || startingPark.length > 4194309) throw Error("Choose a starting park.");
        const runtime = isolated.identityRuntime;
        runtime.config = JSON.stringify({...JSON.parse(runtime.config), startingPark});
      }
      if (isolated?.identityRuntime && sealedToken && ["unfortunate-spacemen","dont-starve-together","unturned","valheim","7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded"].includes(gameSlug)) {
        const runtime = isolated.identityRuntime;
        runtime.config = JSON.stringify({...JSON.parse(runtime.config), sealedToken});
      }
      if (pinnedBinary && isolated?.identityProfile !== identityProfile) throw new Error("Missing private Source runtime");
    } catch {
      releaseAttempt();
      return { error: "Customer runtime isolation could not be prepared. The server was not launched." };
    }
    let startupLogCursor;
    let inputIdentity;
    const spawnGame = () => {
      if (forgeMode && !forgeLaunchAllowed?.(communityServerId)) throw Error("Private room requires qualification");
      const launchMode=runtimeLaunchMode({isolated,communityServerId,gameSlug});
      if (launchMode === "aniv") return spawnAniv(port, {...ctx,resourceLimits,sealedToken}, {cwd,env:spawnEnv});
      if (launchMode === "rimworld") return spawnRimworld(binary, args, { cwd, env: spawnEnv });
      // Give every room its own process group so wrappers and their children
      // stop together. Without this, an AppImage can orphan a live server.
      if (!communityServerId) return spawn(binary, args, { cwd, env: spawnEnv, stdio: ["pipe", "pipe", "pipe"], detached: true });
      fs.mkdirSync(MANAGED_LOG_DIR, { recursive: true, mode: 0o700 });
      const fd = fs.openSync(path.join(MANAGED_LOG_DIR, `${communityServerId}.log`), "a", 0o600);
      let input;
      try {
        if (recipe.startupProbe) {
          const { dev, ino, size } = fs.fstatSync(fd);
          startupLogCursor = { file: path.join(MANAGED_LOG_DIR, communityServerId + ".log"), dev, ino, size };
        }
        if (!isolated && process.platform === "linux" && hasManagedConsole(gameSlug)) {
          input = createManagedConsoleInput();
          inputIdentity = consoleIdentity(input);
          const initialInput = recipe.stdin(port, ctx);
          if (initialInput) fs.writeSync(input, initialInput);
        }
        const stdinMode = recipe.stdin ? "pipe" : "ignore";
        return isolated ? spawnCustomerRuntime(isolated, communityServerId, gameSlug, fd)
          : spawn(binary, args, { cwd, env: spawnEnv, stdio: [input ?? stdinMode, fd, fd], detached: true });
      } finally {
        if (input !== undefined) fs.closeSync(input);
        fs.closeSync(fd);
      }
    };
    let child;
    try { child = spawnGame(); }
    catch (error) {
      releaseAttempt();
      throw error;
    }

    const roomId = `room_${crypto.randomBytes(8).toString("hex")}`;
    const room = {
      roomId,
      partyId,
      communityServerId: communityServerId || null,
      customerOwned: ctx.customerOwned,
      isolationProfile: isolated?.profile || null,
      resourceScope: isolated && child.pid ? resourceScope(communityServerId, child.pid) : null,
      resourceLimits: isolated?.resourceLimits || (ctx.customerOwned && gameSlug==="aneurism-iv" ? resourceLimits : null),
      identityProfile: isolated?.identityProfile || null,
      networkProfile: isolated?.networkProfile || null,
      editionSlug: editionSlug || null,
      gameSlug,
      saveKey: ctx.saveKey || null,
      name: ctx.name,
      host: PUBLIC_IP,
      port,
      pid: child.pid || null,
      processIdentity: processIdentity(child.pid),
      consoleIdentity: inputIdentity,
      child,
      cwd,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
      // When the current process started, which is what the restart decision
      // measures. Not createdAt: a restarted room keeps its original identity.
      processStartedAt: Date.now(),
      restarts: 0,
      /*
       * What this room was actually started with, so PlayBound can show the
       * running values rather than what our database believes it asked for.
       * Only the keys the recipe accepted â€” see settingsForRecipe.
       */
      settings: acceptedSettingsFor(gameSlug, ctx.settings),
      rcon: recipe.rcon || duelControl(mission),
      rconPassword: ctx.rconPassword,
    };

    let initialReady = false;
    let startupProbe = recipe.startupProbe?.(startupLogCursor, ctx);
    const startupLog = [];
    const pushLog = (buf) => {
      for (const line of String(buf).split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) startupLog.push(trimmed.slice(0, 400));
        if (startupLog.length > 20) startupLog.shift();
      }
    };

    observeRoute(mission,room,child);
    observeDuel(mission,room,child,sendRoomRcon);
    child.stdout?.on("data", (buf) => {
      room.lastActivityAt = Date.now();
      startupProbe?.observe("stdout", buf);
      pushLog(buf);
      const line = String(buf).trim();
      if (line) console.log(`[${gameSlug}:${port}] ${line.slice(0, 200)}`);
    });
    child.stderr?.on("data", (buf) => {
      room.lastActivityAt = Date.now();
      startupProbe?.observe("stderr", buf);
      pushLog(buf);
      const line = String(buf).trim();
      if (line) console.warn(`[${gameSlug}:${port}] ${line.slice(0, 200)}`);
    });
    /*
     * Several dedicated servers end their process when a match ends â€” OpenRA's
     * own launch script wraps it in `while true` for exactly that reason. This
     * agent started it once, so the end of a game was indistinguishable from
     * the server dying: everyone booted mid-session, room gone, party wound
     * back to forming with nothing to rejoin.
     *
     * A finished match comes back. A binary that cannot run does not â€” see
     * shouldRestartRoom, which draws that line on how long the process lived.
     */
    const attachExitHandler = (proc) => {
      proc.on("exit", (code) => {
        console.log(`[${gameSlug}:${port}] exited ${code}`);
        if(room.child===proc)void roomNetwork.close(room);
        // A deliberate stop removes the room first, so this is the check for it.
        if (rooms.get(roomId) !== room) return;

        const updateBlock = installationUpdates.blockedReason(gameSlug);
        if (updateBlock) {
          stopRoom(room);
          if (communityServerId) managedJobs.set(communityServerId, {
            status: "stopped", error: updateBlock, gameSlug, at: Date.now(),
          });
          return;
        }

        const decision = shouldRestartRoom({
          testSpawn, initialReady,
          restarts: room.restarts || 0,
          uptimeMs: Date.now() - (room.processStartedAt || room.createdAt || Date.now()),
        });
        if (!decision.restart) {
          console.log(`[${gameSlug}:${port}] not restarting â€” ${decision.reason}`);
          stopRoom(room);
          if (communityServerId) {
            const tail = startupLog.slice(-3).map(line => redactLogLine(line)).join(" | ");
            managedJobs.set(communityServerId, {
              status: "failed",
              error: `${gameSlug} exited with code ${code ?? "unknown"}${tail ? `: ${tail}` : ""}`,
              at: Date.now(),
            });
          }
          return;
        }

        room.restarts = (room.restarts || 0) + 1;
        console.log(
          `[${gameSlug}:${port}] restarting (${room.restarts}/${MAX_RESTARTS}) â€” ${decision.reason}`
        );
        try {
          const next = spawnGame();
          room.child = next;
          room.pid = next.pid || null;
          room.resourceScope = isolated && next.pid ? resourceScope(communityServerId, next.pid) : null;
          room.processIdentity = processIdentity(next.pid);
          room.processStartedAt = Date.now();
          if (communityServerId) persistManagedRooms();
          else persistPartyRooms();
          observeRoute(mission,room,next);
          observeDuel(mission,room,next,sendRoomRcon);
          next.stdout?.on("data", pushLog);
          next.stderr?.on("data", pushLog);
          attachExitHandler(next);
          if (!testSpawn) roomNetwork.restart(room,next);
          if (recipe.stdin) {
            try {
              next.stdin?.write(mission && gameSlug==="mindustry" ? mindustryInput(mission,port) : recipe.stdin(port, ctx));
            } catch (err) {
              console.warn("stdin write failed on restart", err);
            }
          }
        } catch (err) {
          console.warn(`[${gameSlug}:${port}] restart failed:`, err?.message || err);
          stopRoom(room);
          if (communityServerId) {
            managedJobs.set(communityServerId, {
              status: "failed",
              error: `${gameSlug} restart failed: ${err?.message || err}`,
              at: Date.now(),
            });
          }
        }
      });
    };
    attachExitHandler(child);

    if (recipe.stdin) {
      try {
        child.stdin?.write(mission && gameSlug==="mindustry" ? mindustryInput(mission,port) : recipe.stdin(port, ctx));
      } catch (err) {
        console.warn("stdin write failed", err);
      }
    }

    rooms.set(roomId, room);
    if (communityServerId) byManaged.set(communityServerId, roomId);
    else byParty.set(partyId, roomId);
    // Long Steam/map startup must survive an agent restart, too.
    if (communityServerId && gameSlug === "aneurism-iv") persistManagedRooms();

    const readyTimeoutMs = startupReadyTimeout(recipe, identityProfile);
    const startupDeadline = Date.now() + readyTimeoutMs;
    // Reborn's registry probes the public UDP port during registration.
    // Use the ordinary supervised lease only after binding. stopRoom revokes
    // it on failed registration, cancellation or exit. LAN tests stay isolated.
    const earlyNetwork = !testSpawn && recipe.networkBeforeRegistration === true;
    if (earlyNetwork) {
      if (!await waitForServerPort(port, recipe.protocol, child, readyTimeoutMs)) {
        stopRoom(room);
        return {error: gameSlug + " failed to bind before registration"};
      }
      try { await roomNetwork.open(room); }
      catch {
        stopRoom(room);
        return {error:"Network access could not be activated before registration."};
      }
    }
    const portReady = gameSlug === "aneurism-iv"
      ? await waitForAniv(room, child)
      : recipe.waitReady
        ? await recipe.waitReady(room, child, readyTimeoutMs, queryRoomOccupancy)
        : await waitForServerPort(port, recipe.protocol, child, readyTimeoutMs);
    const probeError = portReady && startupProbe ? await startupProbe.verify(child, startupDeadline) : null;
    startupProbe = null;
    if (gameSlug === "aneurism-iv" && rooms.get(roomId) !== room) return {error:managedJobs.get(communityServerId)?.error || "ANEURISM startup was canceled"};
    if (shuttingDown) {
      if (!(communityServerId && gameSlug === "aneurism-iv")) stopRoom(room);
      return { error: "Agent is shutting down" };
    }
    if (!portReady || probeError) {
      const stopWaitMs = stopRoom(room);
      const tail = startupLog.slice(-3).map(line => redactLogLine(line)).join(" | ");
      const detail = tail ? `: ${tail}` : "";
      const exitDetail = child.exitCode !== null ? ` (code ${child.exitCode})` : "";
      const required = recipe.readinessRequirement || `bind port ${port}`;
      lastError = probeError || `${gameSlug} dedicated server did not ${required} within ${readyTimeoutMs}ms${exitDetail}${detail}`;
      if (room.stopPromise && !(await room.stopPromise)) return { error: lastError + " (stop unconfirmed)" };
      if (!(await waitForStoppedRoom(room.pid, room.processIdentity, stopWaitMs + 750))) {
        return { error: lastError + " (stop unconfirmed)" };
      }
      if (probeError || recipe.readinessRequirement) return { error: lastError };
      console.warn(`[${gameSlug}:${port}] ${lastError} â€” trying another port`);
      if (gameSlug === "aneurism-iv") return {error:lastError};
      continue;
    }

    // Some servers bind before their map/world finishes loading. Preserve a
    // recipe's extra stabilization window after the authoritative port bind.
    const graceMs = Number(recipe.startupGraceMs) || 0;
    if (graceMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, graceMs));
      if (shuttingDown) {
        stopRoom(room);
        return { error: "Agent is shutting down" };
      }
      if (child.exitCode !== null || child.signalCode !== null) {
        stopRoom(room);
        const tail = startupLog.slice(-3).map(line => redactLogLine(line)).join(" | ");
        const detail = tail ? `: ${tail}` : "";
        lastError = `${gameSlug} dedicated process exited during startup stabilization${detail}`;
        continue;
      }
    }

    if (!testSpawn && !earlyNetwork) {
      try { await roomNetwork.open(room); }
      catch (error) {
        stopRoom(room);
        return {error:"Network access could not be activated. Retry or contact hosting support."};
      }
    }
    initialReady = true;
    if (communityServerId) persistManagedRooms();
    else persistPartyRooms();
    // Commands some recipes need once the game is up (ET's Omni-bot fill).
    // Best effort and off the start path: a missed command costs bots, not the room.
    if (typeof recipe.afterStartCommands === "function" && room.rcon && room.rconPassword) {
      void runAfterStartCommands(room, recipe.afterStartCommands(ctx) || []);
    }
    return { room };
  }

  return { error: lastError };
}

/** Send a recipe's post-start commands, retrying while the game finishes loading. */
async function runAfterStartCommands(room, commands) {
  for (const command of commands) {
    for (let attempt = 0; attempt < 6; attempt++) {
      if (!rooms.has(room.roomId)) return;
      try {
        const reply = await sendRoomRcon(room, command);
        if (!/unknown command/i.test(String(reply || ""))) break;
      } catch {
        /* not ready yet */
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

function testPartyId(gameSlug) {
  return `pb-admin-test-${gameSlug}`;
}

const activeSpawnTests = new Map();

function runTestSpawn(gameSlug, rental = false) {
  const result = error => Promise.resolve({ ok: false, skipped: true, error, durationMs: 0 });
  if (rental && !isPartyRental(gameSlug)) return result("This game has no separate rental test.");
  const existing = activeSpawnTests.get(gameSlug);
  if (existing) return existing.rental === rental ? existing : result("Another test of this game is still running.");
  const task = testGameLifecycle(gameSlug, rental).finally(() => {
    activeSpawnTests.delete(gameSlug);
    if (!byParty.has(testPartyId(gameSlug))) recipes[gameSlug]?.cleanupTestConfig?.();
  });
  task.rental = rental;
  activeSpawnTests.set(gameSlug, task);
  return task;
}

async function stopTestRoom(room) {
  const waitMs = stopRoom(room);
  if (room.stopPromise && !(await room.stopPromise)) return false;
  return waitForStoppedRoom(room.pid, room.processIdentity, waitMs + 750);
}

async function testGameLifecycle(gameSlug, rental = false) {
  // A rented room of a party game is a separate installation, so its result never replaces the party one.
  const record = result => recordSpawnTest(rental ? gameSlug + ":rental" : gameSlug, result);
  const started = Date.now();
  const partyId = testPartyId(gameSlug);
  // A Steam login token cannot be used by two simultaneous servers.
  let steamToken = null;
  if (gameSlug === "unfortunate-spacemen") {
    if ([...rooms.values()].some(r => r.gameSlug === gameSlug)) {
      return {ok:false, skipped:true, error:"Spacemen is already running. Retry when it stops.", durationMs:0};
    }
    steamToken = spacemenTestToken();
    if (!steamToken) {
      return {ok:false, skipped:true, error:"Configure a dedicated Steam login token for the Spacemen startup test.", durationMs:0};
    }
  }
  // Skip resource and credential conflicts before any automatic archive restore.
  const unavailable = worldMemoryError(gameSlug, rooms.values(), pendingWorldMiB);
  if (unavailable) return {ok:false, skipped:true, error:unavailable, durationMs:0};
  const prerequisite = recipes[gameSlug]?.startupTestBlocker?.(partyId, rooms.values());
  if (prerequisite) return {ok:false, skipped:true, error:prerequisite, durationMs:0};
  const existingId = byParty.get(partyId);
  if (existingId && rooms.has(existingId)) {
    if (!(await stopTestRoom(rooms.get(existingId)))) {
      const error = "The previous test server did not confirm shutdown";
      const result = { ok: false, error, durationMs: Date.now() - started };
      record(result);
      return result;
    }
  }

  const volume = await prepareInstallation(gameSlug);
  const resolved = resolveRecipe(gameSlug);
  if (!resolved) {
    const error = `Game ${gameSlug} is not hostable`;
    record({ ok: false, error, durationMs: Date.now() - started });
    return { ok: false, error, durationMs: Date.now() - started };
  }
  if (!resolved.binary) {
    const error = missingDedicatedBinaryMessage(gameSlug, resolved.recipe);
    record({ ok: false, error, durationMs: Date.now() - started });
    return { ok: false, error, durationMs: Date.now() - started };
  }

  const audit = resolved.recipe.startupTestOptions?.() ?? managedTestOptions(gameSlug, crypto.randomBytes(12).toString("hex"),
    () => fs.readFileSync(path.join(GAMES_ROOT, "openrct2", "park.sv6")), steamToken, rental);
  if (audit.communityServerId && byManaged.has(audit.communityServerId)) throw Error("Startup test identity collision");
  const result = await startRoom({
    gameSlug,
    partyId,
    ...audit,
    name: `PlayBound test ${gameSlug}`.slice(0, 40),
    testSpawn: true,
  });
  const durationMs = Date.now() - started;

  if (result.error) {
    // A blocked attempt did not test the executable. Preserve the last actual test.
    if (/maintenance|at capacity|insufficient available memory/i.test(result.error)) {
      return {ok:false, skipped:true, error:result.error, durationMs};
    }
    record({ ok: false, error: result.error, durationMs });
    return { ok: false, error: result.error, durationMs };
  }

  const port = result.room?.port ?? null;
  const childPid = result.room?.child?.pid;
  // Collect two samples while the server is idle; the first establishes the
  // CPU delta baseline. This is an audit observation, not Join verification.
  const first = childPid ? roomMetrics(result.room) : { available: false };
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const second = childPid ? roomMetrics(result.room) : { available: false };
  const resources = second.available ? {
    rssBytes: second.rssBytes,
    cpuCores: second.cpuCores,
    sampleIntervalMs: 1500,
    scope: "process-group",
    processCount: second.processCount,
  } : first;
  if (rooms.get(result.room.roomId) !== result.room || result.room.child?.exitCode != null ||
      result.room.child?.signalCode != null) {
    if (rooms.get(result.room.roomId) === result.room) await stopTestRoom(result.room);
    const failure = {ok:false, error:"Test server exited while sampling startup resources", durationMs, port};
    record(failure);
    return failure;
  }
  if (!(await stopTestRoom(result.room))) {
    const failure = { ok: false, error: "Test server started but shutdown could not be confirmed", durationMs, port, resources };
    record(failure);
    return failure;
  }

  record({ ok: true, durationMs, port, resources, revision: volume || installationRevision(resolveRecipe(gameSlug).binary, gameSlug), version: getCachedGameVersions().versions?.[gameSlug] });
  return { ok: true, durationMs, port, resources };
}

async function runTestSpawnAll() {
  const slugs = Object.keys(recipes);
  const results = {};
  const onDemand = inventoryProbe();
  for (const slug of slugs) {
    // Testing everything must not download the whole archive.
    if (onDemand(recipes[slug].binaries) || hasArchivedFiles(slug)) {
      results[slug] = {ok:false, skipped:true, error:"On-demand installation. Test individually."};
      continue;
    }
    const { binary } = resolveRecipe(slug);
    if (!binary) {
      results[slug] = {
        ok: false,
        skipped: true,
        error: "Binary not installed â€” skipped",
      };
      continue;
    }
    results[slug] = await runTestSpawn(slug);
  }
  return results;
}

function publicRoom(room) {
  const steamStatus = room.gameSlug === "aneurism-iv" ? anivStatus(room) : null;
  return {
    roomId: room.roomId,
    partyId: room.partyId,
    communityServerId: room.communityServerId || null,
    isolationProfile: room.isolationProfile || null,
    resourceScope: room.resourceScope || null,
    resourceLimits: room.resourceLimits || null,
    identityProfile: room.identityProfile || null,
    networkAccess: roomNetwork.state(room),
    networkProfile: room.networkProfile || null,
    gameSlug: room.gameSlug,
    name: room.name,
    host: room.gameSlug === "aneurism-iv" ? null : room.host || PUBLIC_IP,
    port: room.gameSlug === "aneurism-iv" ? null : room.port,
    ...(room.gameSlug === "aneurism-iv" ? {status:steamStatus?.ready === true ? "running" : "pending",join:{kind:"steam",serverId:steamStatus?.ready === true ? steamStatus.steamServerId : null}} : {}),
    createdAt: room.createdAt,
    processStartedAt: room.processStartedAt,
    settings: room.settings || {},
    // Set while a game that used to answer has stopped answering; the site restarts it.
    unresponsiveSince: room.unresponsiveSince || null,
    pid: room.pid || null,
    // Whether this room can take live commands â€” not the password that does it.
    rcon: room.rcon || null,
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);

  if (roomScope && !roomScope.route(req.method, url.pathname, byManaged.get(roomScope.id))) {
    json(res, 403, { error: "Unavailable in a private room" });
    return;
  }
  if (req.method === "GET" && url.pathname === "/health") {
    const { versions: gameVersions, cachedAt: gameVersionsCachedAt } = getCachedGameVersions();
    json(res, 200, {
      ok: true,
      publicIp: PUBLIC_IP || null,
      rooms: rooms.size,
      games: listInstalled(),
      gameStatus: listGameHostStatus(),
      occupancyQueries:[...LOCAL_QUERY_GAMES],
      campaignRoutes:verifiedRoutes(),
      campaignDuels:openDuels(),
      campaignRooms:process.env.PLAYBOUND_CAMPAIGN_ROOMS==="1",
      // This build accepts a co-op mission with one seat.
      campaignSolo:process.env.PLAYBOUND_CAMPAIGN_ROOMS==="1",
      lastSpawnTest: getLastSpawnTests(),
      gameVersions,
      gameVersionsCachedAt,
    });
    return;
  }

  // Public mirror downloads â€” not agent API routes like /metrics or /rooms.
  const normalizedPath = url.pathname.replace(/\/+$/, "") || "/";
  if (
    (req.method === "GET" || req.method === "HEAD") &&
    !url.pathname.startsWith("/mirror/") &&
    !isAgentGetPath(normalizedPath)
  ) {
    await serveArchivedFile(req, res, url.pathname.replace(/^\/+/, ""));
    return;
  }

  if (!authorized(req)) {
    json(res, 401, { error: "Unauthorized" });
    return;
  }

  try {
    if (req.method === "GET" && url.pathname === "/managed/capacity") {
      json(res, 200, { workers: privateFleet ? await privateFleet.capacity() : [] });
      return;
    }
    if (req.method === "POST" && url.pathname === "/managed/enroll") {
      const body = await readBody(req);
      const id = privateFleet ? await privateFleet.claim(body) : null;
      json(res, id ? 201 : 409, id ? { id, maxSlots: privateFleet.slotLimit(id) } : { error: "No prepared private room is available for this game and region." });
      return;
    }
    const assigned = privateFleet && url.pathname.match(/^\/managed\/([a-f0-9]{24})(?:\/|$)/i);
    if (assigned && privateFleet.has(assigned[1].toLowerCase())) {
      const body = req.method === "POST" ? await readBody(req) : undefined;
      const result = await privateFleet.route(assigned[1].toLowerCase(), req.method, url.pathname, body);
      res.setHeader("Cache-Control", "no-store");
      json(res, result.status, result.data);
      return;
    }
    if (url.pathname === "/network" && ["GET","POST"].includes(req.method)) {
      try {
        const input=req.method==="GET"?{action:"status"}:await readBody(req);
        if (!["status","sync","block","release","detail","observe","auto","baseline","elevate"].includes(input?.action)) {
          json(res,400,{error:"Invalid action"}); return;
        }
        const report=["sync","block","release"].includes(input.action)?await roomNetwork.sync(input.action,input.key,input.actor):await roomNetwork.status(input);
        if(report?.protection?.valid){
          for(const room of rooms.values()){
            const sample=report.protection.rooms[room.communityServerId||room.roomId];
            if(!sample||!Object.hasOwn(report.protection.rooms,room.communityServerId||room.roomId))continue;
            const usage=roomMetrics(room);
            if(usage?.available){
              sample.cpuCores=usage.cpuCores;
              sample.rssBytes=usage.rssBytes;
            }
          }
        }
        json(res,report?.ok?200:503,report||{error:"Unavailable"});
      } catch {json(res,503,{error:"Network supervisor unavailable"});}
      return;
    }
    if (req.method === "GET" && url.pathname === "/updates") {
      json(res, 200, { ...installationUpdates.snapshot(), daily: dailyInstallationUpdates.snapshot() });
      return;
    }
    if (req.method === "POST" && url.pathname === "/updates") {
      const body = await readBody(req);
      try {
        if (body.action === "cancel") installationUpdates.cancel(body.id);
        else if (["evict-depot-assets","evict-layout-assets"].includes(body.action)) {
          json(res,200,{bytesReleased:await installationUpdates.evictDepot(body.key,body.rollbackId,body.action === "evict-layout-assets")});
          return;
        }
        else if (body.action === "evict-cached-master") await installationUpdates.evict(body.key);
        // The coordinator restores archived files itself, after answering. That can take most of an hour.
        else installationUpdates.queue(body.key, body.action, body.actor);
        json(res, 202, { ...installationUpdates.snapshot(), daily: dailyInstallationUpdates.snapshot() });
      } catch (error) {
        json(res, 409, { error: error instanceof Error ? error.message : "Could not queue installation update" });
      }
      return;
    }
    if (req.method === "GET" && url.pathname === "/cache") {
      json(res, 200, { ...installationCache.report(releasableInstallations(GAMES_ROOT)), holds: installationCache.holds(), preloads: preloader.status() });
      return;
    }
    if (req.method === "PUT" && url.pathname === "/cache/schedule") {
      const body = await readBody(req);
      let scheduled;
      try { scheduled = installationCache.setSchedule(body); }
      catch { json(res, 400, { error: "Invalid cache schedule" }); return; }
      void preloader.add(scheduled);
      json(res, 202, { ok: true, holds: scheduled.length, preloads: preloader.status() });
      return;
    }
    if (req.method === "POST" && url.pathname === "/cache/preload") {
      const { gameSlug, partyId } = await readBody(req);
      if (typeof gameSlug !== "string" || !Object.hasOwn(recipes, gameSlug)) { json(res, 404, { error: "Game is not hosted here" }); return; }
      // A party usually starts within the hour. After that it is ordinary recent use.
      try { installationCache.hold(gameSlug, partyId, 60); }
      catch { json(res, 400, { error: "Invalid party" }); return; }
      void preloader.add([gameSlug]);
      json(res, 202, { ok: true });
      return;
    }
    if (req.method === "GET" && url.pathname === "/metrics") {
      const metrics = await collectMetrics(PUBLIC_IP);
      json(res, 200, metrics);
      return;
    }

    if (req.method === "GET" && url.pathname === "/rooms") {
      json(res, 200, { rooms: [...rooms.values()].filter((r) => !r.communityServerId).map(publicRoom), starts: installProgress.list() });
      return;
    }

    if (req.method === "GET" && url.pathname === "/managed") {
      reapExitedManagedRooms();
      for (const room of rooms.values()) {
        if (room.gameSlug === "aneurism-iv" && room.communityServerId && managedJobs.get(room.communityServerId)?.status === "recovering" && anivStatus(room)?.ready === true) {
          managedJobs.set(room.communityServerId, { status: "running", gameSlug: room.gameSlug, at: Date.now() });
        }
      }
      const inventory = {
        rooms: [...rooms.values()].filter((r) => r.communityServerId).map((r) => ({
          ...publicRoom(r), resources: roomMetrics(r),
        })),
        jobs: Object.fromEntries([...managedJobs].map(([id, job]) => {
          const install = job.status === "pending" ? installProgress.view(id) : null;
          return [id, install ? { ...job, install } : job];
        })),
      };
      const assignment = roomScope && { id:roomScope.id, game:roomScope.game, ready:Boolean(resolveRecipe(roomScope.game)?.binary) };
      json(res, 200, privateFleet ? await privateFleet.list(inventory.rooms, inventory.jobs) : { ...inventory, ...(assignment ? {assignment} : {}) });
      return;
    }

    const hunter = url.pathname.match(/^\/managed\/([a-f0-9]{24})\/hunter$/);
    if (req.method === "POST" && hunter) {
      res.setHeader("Cache-Control","private, no-store");
      const current = () => rooms.get(byManaged.get(hunter[1]));
      try {
        const {member,runtimeId} = await readBody(req, 256);
        const room = current();
        if (!room || !runtimeId || room.roomId !== runtimeId) throw Error("Room changed");
        const credentials = await hunterLogin(room,member);
        if (current() !== room) throw Error("Room changed");
        json(res,200,credentials);
      } catch { json(res,409,{error:"Hunter login unavailable"}); }
      return;
    }

    const logsMatch = url.pathname.match(/^\/managed\/([a-fA-F0-9]{24})\/logs$/);
    if (req.method === "GET" && logsMatch) {
      const id = logsMatch[1];
      const room = rooms.get(byManaged.get(id));
      try {
        const secrets = [
          ...logSecretValues(process.env), ...logSecretValues(room?.settings), room?.rconPassword,
        ];
        let result = { available: false, lines: [], truncated: false };
        for (const filename of managedLogFiles(MANAGED_LOG_DIR, process.env.HOME || "/var/lib/playbound-host", id, room)) {
          const candidate = await readCapturedLogFile(filename, secrets);
          if (candidate.available) result = candidate;
          if (result.lines.length) break;
        }
        if (!result.available) {
          result = await queryAnivLogs(id);
          result.lines = result.lines.map(line => redactLogLine(line, secrets));
        }
        res.setHeader("Cache-Control", "no-store");
        json(res, 200, result);
      } catch { json(res, 503, { error: "Server output is unavailable" }); }
      return;
    }

    const playerQueryMatch = url.pathname.match(/^\/managed\/([a-zA-Z0-9_-]{6,80})\/players$/);
    if (req.method === "GET" && playerQueryMatch) {
      const roomId = byManaged.get(playerQueryMatch[1]);
      const room = roomId ? rooms.get(roomId) : null;
      if (!room) { json(res, 404, { error: "Managed room not found" }); return; }
      // Each game's own local query; null means unknown, never empty.
      const occupancy = room.gameSlug === "factorio" && room.identityProfile === "factorio-unix-v1"
        ? await factorioOccupancy(room, MANAGED_LOG_DIR) : await queryRoomOccupancy(room);
      if(Number.isInteger(occupancy?.players))room.population={at:Date.now(),count:occupancy.players};
      // Fall back to the configured slot limit when the query protocol does
      // not report a cap (e.g. TCP-counting games like Hedgewars, or TES3MP
      // before the config-read was added).
      const maxPlayers = occupancy?.maxPlayers ?? (Number.isInteger(room.settings?.maxPlayers) && room.settings.maxPlayers > 0 ? room.settings.maxPlayers : null);
      const bots = occupancy?.bots ?? null;
      json(res, 200, occupancy ? { players: occupancy.players, maxPlayers, bots } : { players: null, maxPlayers, bots });
      return;
    }

    if (req.method === "POST" && url.pathname === "/managed") {
      const body = await readBody(req, req.headers["x-playbound-park"] === "1" ? 4259840 : 64000);
      const assignedId = String(body.communityServerId || "").trim().toLowerCase();
      if (privateFleet?.has(assignedId)) {
        const result = await privateFleet.route(assignedId, req.method, url.pathname, body);
        json(res, result.status, result.data);
        return;
      }
      if (body.privateWorker && !roomScope) {
        json(res, 503, { error: "Assigned worker unavailable" });
        return;
      }
      if (roomScope && !roomScope.start(body)) {
        json(res, 403, { error: "Private room assignment mismatch" });
        return;
      }
      const communityServerId = String(body.communityServerId || "").trim();
      const gameSlug = String(body.gameSlug || "").trim();
      if (!/^[a-zA-Z0-9_-]{6,80}$/.test(communityServerId) || !recipes[gameSlug]) {
        json(res, 400, { error: "Valid communityServerId and hostable gameSlug required" });
        return;
      }
      const retainedIdentity = managedJobs.get(communityServerId)?.identityProfile;
      const identityProfile = body.identityProfile === undefined ? retainedIdentity : body.identityProfile;
      if (retainedIdentity && retainedIdentity !== identityProfile) {
        json(res, 409, { error: "Customer identity profile cannot be downgraded" }); return;
      }
      if (identityProfile !== undefined && (!supportsCustomerIdentity(gameSlug) || identityProfile !== `${gameSlug}-unix-v1` || body.customerOwned !== true || !/^[a-f0-9]{24}$/.test(communityServerId))) {
        json(res, 400, { error: "Unsupported customer identity handoff" }); return;
      }
      const activeId = byManaged.get(communityServerId);
      if (activeId && rooms.has(activeId)) {
        const room = rooms.get(activeId);
        if (room.gameSlug !== gameSlug) {
          json(res, 409, { error: "Managed identity is already bound to another game" });
          return;
        }
        const status = room.gameSlug === "aneurism-iv" && anivStatus(room)?.ready !== true ? "pending" : "running";
        json(res, status === "pending" ? 202 : 200, { status, room: publicRoom(room) });
        return;
      }
      const current = managedJobs.get(communityServerId);
      if (current?.status === "pending") {
        json(res, 202, current);
        return;
      }
      const job = { status: "pending", gameSlug, startedAt: Date.now(), ...(identityProfile ? { identityProfile } : {}) };
      managedJobs.set(communityServerId, job);
      void startRoom({
        communityServerId, gameSlug, partyId: null,
        name: String(body.name || "PlayBound.Club Community Server").slice(0, 40),
        editionSlug: body.editionSlug, mod: body.mod, settings: body.settings,
        customerOwned: body.customerOwned === true,
        sealedToken: body.sealedToken,
        startingPark: gameSlug === "openrct2" ? body.startingPark : undefined,
        resourceLimits: body.resourceLimits,
        identityProfile,
      }).then((result) => {
        if (gameSlug === "aneurism-iv" && managedJobs.get(communityServerId)?.canceled) return;
        managedJobs.set(communityServerId, result.error
          ? { status: "failed", error: result.error, at: Date.now() }
          : { status: "running", room: publicRoom(result.room), at: Date.now() });
      }).catch((error) => {
        if (gameSlug === "aneurism-iv" && managedJobs.get(communityServerId)?.canceled) return;
        managedJobs.set(communityServerId, { status: "failed", error: String(error?.message || error), at: Date.now() });
      });
      json(res, 202, job);
      return;
    }

    /*
     * World-data restore points for a paid server: { action: "list" | "create"
     * | "restore", gameSlug, retention?, backupId? }. The platform names the
     * game; the module picks the one folder that server owns, so a caller
     * never supplies a path. A restore replaces the world on disk, so it is
     * refused while the server runs or is starting.
     */
    const filesMatch = url.pathname.match(/^\/managed\/([a-fA-F0-9]{24})\/files$/);
    if (req.method === "POST" && filesMatch) {
      const serverId = filesMatch[1].toLowerCase();
      const body = await readBody(req, 4 * 1024 ** 2 + 4096);
      const gameSlug = String(body.gameSlug || "");
      if (roomScope && gameSlug !== roomScope.game) {
        json(res, 403, { error: "Private world assignment mismatch" });
        return;
      }
      if (!isWorldBackupGame(gameSlug)) { json(res, 400, { error: "No isolated saved-data folder is available for this game" }); return; }
      try {
        const result = await startCoordinator.withPartyLock(`managed:${serverId}`, () => {
          const activeId = byManaged.get(serverId);
          const active = activeId ? rooms.get(activeId) : null;
          if (active && active.customerOwned !== true) throw new Error("Only customer-owned server files can be managed");
          if (["write", "delete", "restore", "mkdir", "upload-begin", "upload-chunk", "upload-commit", "rust-wipe"].includes(body.action) && (active || managedJobs.get(serverId)?.status === "pending")) throw new Error("Stop the server before changing its files");
          return managedJobs.get(serverId)?.identityProfile ? runIsolatedFileOperation(serverId, gameSlug, body) : manageDedicatedFiles(serverId, gameSlug, body);
        });
        json(res, 200, result);
      } catch (error) {
        // Filesystem errors contain absolute paths. Never send those to clients.
        json(res, 409, { error: error?.code ? error.code === "ENOENT" ? "No saved files exist at this location yet" : "The file operation could not complete" : String(error?.message || "The file operation failed") });
      }
      return;
    }

    // Party saved worlds the platform expired (unused past retention).
    const savedWorldMatch = url.pathname.match(/^\/saved-worlds\/([A-Za-z0-9_-]{1,64})$/);
    if (req.method === "DELETE" && savedWorldMatch && validSavedWorldId(savedWorldMatch[1])) {
      try {
        const removed = deleteSavedWorldFolders(savedWorldMatch[1], { hostHome: process.env.HOME || "/var/lib/playbound-host", rooms: [...rooms.values()] });
        json(res, 200, { ok: true, removed });
      } catch (error) {
        json(res, error?.code === "WORLD_IN_USE" ? 409 : 500, { error: error?.code === "WORLD_IN_USE" ? error.message : "The saved world could not be deleted" });
      }
      return;
    }

    const worldBackupMatch = url.pathname.match(/^\/managed\/([a-fA-F0-9]{24})\/world-backups$/);
    if (req.method === "POST" && worldBackupMatch) {
      // Lower-cased: the room registry is keyed by the platform's lower-case id.
      const serverId = worldBackupMatch[1].toLowerCase();
      const body = await readBody(req);
      const gameSlug = String(body.gameSlug || "");
      if (roomScope && !roomScope.matchesWorld(serverId, body.gameSlug)) {
        json(res, 403, { error: "Private world assignment mismatch" });
        return;
      }
      if (!isWorldBackupGame(gameSlug)) {
        json(res, 400, { error: "This game has no world-data backups" });
        return;
      }
      const retention = Number.isInteger(body.retention) ? body.retention : 3;
      const activeId = byManaged.get(serverId);
      const busy = Boolean((activeId && rooms.has(activeId)) || managedJobs.get(serverId)?.status === "pending");
      const snapshot = (fn, args) => startCoordinator.withPartyLock(`managed:${serverId}`, () => {
        const profile = managedJobs.get(serverId)?.identityProfile;
        const active = byManaged.get(serverId);
        const running = Boolean((active && rooms.has(active)) || managedJobs.get(serverId)?.status === "pending");
        if (running && (fn === "restoreWorldBackup" || ((profile || OFFLINE_BACKUP_GAMES.includes(gameSlug)) && fn === "createWorldBackup"))) throw new Error("Stop the server before creating or restoring isolated world data.");
        return profile ? runIsolatedWorldBackup(fn,args) : runWorldBackup(fn,args);
      });
      try {
        if (body.action === "list") {
          // `automatic` tells the site this agent keeps scheduled backups apart from the owner's.
          json(res, 200, { automatic: true, backups: await snapshot("listWorldBackups", [serverId, gameSlug]) });
        } else if (body.action === "create") {
          json(res, 200, { backup: await snapshot("createWorldBackup", [serverId, gameSlug, retention, undefined, body.kind === "automatic" ? "automatic" : "manual"]) });
        } else if (body.action === "restore") {
          if (busy) {
            json(res, 409, { error: "Stop the server before restoring its world data." });
            return;
          }
          json(res, 200, { result: await snapshot("restoreWorldBackup", [serverId, gameSlug, String(body.backupId || ""), retention]) });
        } else {
          json(res, 400, { error: "Unknown action" });
        }
      } catch (error) {
        json(res, 422, { error: String(error?.message || "World-data backup failed") });
      }
      return;
    }

    const managedMatch = url.pathname.match(/^\/managed\/([a-zA-Z0-9_-]{6,80})$/);
    if (req.method === "DELETE" && managedMatch) {
      const communityServerId = managedMatch[1];
      const pending = managedJobs.get(communityServerId);
      if (pending?.status === "pending" && pending.gameSlug !== "aneurism-iv") {
        json(res, 409, { error: "Provisioning is still in progress" });
        return;
      }
      if (pending?.gameSlug === "aneurism-iv") managedJobs.set(communityServerId,{...pending,status:"stopped",canceled:true});
      const roomId = byManaged.get(communityServerId);
      const room = roomId ? rooms.get(roomId) : null;
      if (room) {
        const failure = await stopManagedRoom(room);
        if (failure) { json(res, failure.status, {error:failure.error}); return; }
      }
      // Retain the explicit stop result for the next control-plane reconcile.
      managedJobs.set(communityServerId, { status: "stopped", at: Date.now() });
      json(res, 200, { ok: true });
      return;
    }

    if (req.method==="POST" && url.pathname==="/campaign-rooms") {
      if(process.env.PLAYBOUND_CAMPAIGN_ROOMS!=="1")return json(res,404,{error:"Campaigns disabled"});
      const handle=campaignEndpoint({
        lookup:id=>rooms.get(byParty.get(id)),start:startRoom,stop:stopTestRoom,
        lock:(id,fn)=>startCoordinator.withPartyLock(id,fn),address:publicRoom
      });
      const [status,body]=await handle(await readBody(req));
      return json(res,status,body);
    }
    if (req.method === "POST" && url.pathname === "/rooms") {
      const body = await readBody(req);
      const gameSlug = String(body.gameSlug || "").trim();
      const partyId = String(body.partyId || "").trim();
      if (!gameSlug || !partyId) {
        json(res, 400, { error: "gameSlug and partyId are required" });
        return;
      }
      const result = await startRoom({
        gameSlug,
        partyId,
        name: body.name,
        editionSlug: body.editionSlug,
        mod: body.mod,
        /*
         * Host-chosen server settings, declared and already validated against
         * the game's schema by platform/src/lib/serverControl. The recipe
         * still picks only the keys it knows, because this agent is reachable
         * with the shared secret and must not trust a body to be well-formed.
         */
        settings: body.settings,
        leaderUsername: body.leaderUsername,
        saveKey: body.saveKey,
      });
      if (result.error) {
        json(res, 409, { error: result.error });
        return;
      }
      json(res, 201, publicRoom(result.room));
      return;
    }

    // Admin spawn test â€” verifies dedicated binary starts and passes grace window.
    if (req.method === "POST" && url.pathname === "/test-spawn") {
      const body = await readBody(req);
      if (body.all) {
        const results = await runTestSpawnAll();
        json(res, 200, { ok: Object.values(results).every(result => result.ok || result.skipped), results, lastSpawnTest: getLastSpawnTests() });
        return;
      }
      const gameSlug = String(body.gameSlug || "").trim();
      if (!gameSlug) {
        json(res, 400, { error: "gameSlug or all:true is required" });
        return;
      }
      const result = await runTestSpawn(gameSlug, body.rental === true);
      json(res, result.ok ? 200 : 409, {
        ...result,
        gameSlug,
        lastSpawnTest: getLastSpawnTests(),
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/ensure-missing") {
      const results = await ensureMissingGames();
      json(res, 200, {
        ok: Object.values(results).every((r) => r.ok),
        ensureable: listEnsureableSlugs(),
        games: listInstalled(),
        results,
      });
      return;
    }

    const ensureMatch = url.pathname.match(/^\/ensure\/([^/]+)$/);
    if (req.method === "POST" && ensureMatch) {
      const slug = decodeURIComponent(ensureMatch[1]);
      if (!canEnsure(slug)) {
        json(res, 400, { error: `No auto-install recipe for ${slug}` });
        return;
      }
      const result = await ensureGame(slug);
      json(res, result.ok ? 200 : 500, {
        ...result,
        games: listInstalled(),
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/mirror/archive") {
      const result = await queueArchive(await readBody(req));
      json(res, result.error ? 400 : result.status === "uploading" ? 202 : 200, result);
      return;
    }

    if (req.method === "POST" && url.pathname === "/mirror/s3-archive") {
      const result = await queueS3Archive(await readBody(req));
      json(res, result.error ? 400 : result.status === "uploading" ? 202 : 200, result);
      return;
    }
    if (req.method === "POST" && url.pathname === "/mirror/moddb-resolve") {
      const body = await readBody(req);
      try {
        const result = await resolveModdbPackage(body.page, body.filename);
        json(res, 200, result);
      } catch (error) {
        console.warn("[moddb-resolve] failed", error instanceof Error ? error.message.slice(0, 200) : "Unknown failure");
        json(res, 502, { error: "ModDB could not provide the requested package; retry later or use the current release" });
      }
      return;
    }
    if (req.method === "GET" && url.pathname === "/mirror/s3-jobs") {
      json(res, 200, { jobs: s3ArchiveJobs.list(url.searchParams.get("prefix")) });
      return;
    }
    const s3ArchiveMatch = url.pathname.match(/^\/mirror\/s3-archive\/(.+)$/);
    if (req.method === "GET" && s3ArchiveMatch) {
      const result = s3ArchiveStatus(decodeURIComponent(s3ArchiveMatch[1]));
      // A failed transfer is still a successful status lookup.
      json(res, result.error && !result.status ? 400 : 200, result);
      return;
    }

    const archiveMatch = url.pathname.match(/^\/mirror\/archive\/(.+)$/);
    if (req.method === "GET" && archiveMatch) {
      const result = await archiveStatus(decodeURIComponent(archiveMatch[1]));
      json(res, result.error ? 400 : 200, result);
      return;
    }
    if (req.method === "DELETE" && archiveMatch) {
      const result = await deleteArchivedFile(decodeURIComponent(archiveMatch[1]));
      json(res, result.error ? 400 : 200, result);
      return;
    }

    /*
     * Run one command on a room's game server.
     *
     * The caller names a room, not a host, a port or a password â€” those are
     * ours. Commands themselves are composed by the platform from declared
     * settings (see src/lib/serverControl/rcon.ts); this endpoint is the
     * transport and deliberately does not try to be a second validator of
     * something it cannot interpret.
     */
    const rvglLobbyMatch = url.pathname.match(/^\/rooms\/(room_[a-f0-9]{16})\/rvgl-lobby$/);
    if ((req.method === "GET" || req.method === "POST") && rvglLobbyMatch) {
      const room = rooms.get(rvglLobbyMatch[1]);
      if (!room || room.gameSlug !== "re-volt-rvgl" || !room.pid ||
          !isSameProcess(room.pid, room.processIdentity)) {
        json(res, 404, { error: "RVGL lobby is not running" });
        return;
      }
      if (!sharedRvglLobbyAvailable(room) && !privateRvglLobbyAvailable(room)) {
        json(res, 409, { error: "RVGL lobby controls are unavailable for this room" });
        return;
      }
      res.setHeader("cache-control", "no-store");
      try {
        if (req.method === "GET") {
          json(res, 200, privateRvglLobbyAvailable(room)
            ? await privateRvglLobby(room, "capture") : { image: await captureRvglLobby(room.port) });
        } else {
          const input = await readBody(req);
          if (privateRvglLobbyAvailable(room)) await privateRvglLobby(room, "input", input);
          else await sendRvglLobbyInput(room.port, input);
          room.lastActivityAt = Date.now();
          json(res, 200, { ok: true });
        }
      } catch (error) {
        json(res, 502, { error: error instanceof Error ? error.message : "RVGL display unavailable" });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/server-browser/firestorm") {
      try {
        json(res, 200, await firestormRooms());
      } catch {
        json(res, 502, { error: "Firestorm directory unavailable" });
      }
      return;
    }
    if (req.method === "GET" && url.pathname === "/server-browser/hedgewars") {
      // netserver.hedgewars.org refuses the Render-hosted master adapter.
      try {
        json(res, 200, { servers: await pollHedgewars() });
      } catch (error) {
        json(res, 502, { error: "Hedgewars lobby did not answer" });
        console.warn("[hedgewars] lobby query failed:", error?.message || error);
      }
      return;
    }
    if (req.method === "GET" && url.pathname === "/server-browser/rimworld") {
      try {
        const binary = resolveRecipe("rimworld-together", {})?.binary;
        if (!binary) throw new Error("RimWorld Together is not installed");
        json(res, 200, { servers: await queryRimworldBrowser(binary) });
      } catch (error) { json(res, 502, { error: error.message }); }
      return;
    }
    const rconMatch = url.pathname.match(/^\/rooms\/([^/]+)\/rcon$/);
    if (req.method === "POST" && rconMatch) {
      const room = rooms.get(rconMatch[1]);
      if (!room) {
        json(res, 404, { error: "No such room" });
        return;
      }
      const factorioConsole = room.gameSlug === "factorio" && room.identityProfile === "factorio-unix-v1";
      if (!factorioConsole && room.gameSlug !== "rimworld-together" && (!room.rcon || !room.rconPassword)) {
        json(res, 409, { error: `${room.gameSlug} rooms do not take live commands` });
        return;
      }
      const body = await readBody(req);
      const command = String(body.command || "").trim();
      if (!command) {
        json(res, 400, { error: "command is required" });
        return;
      }
      try {
        room.lastActivityAt = Date.now();
        if (room.gameSlug === "rimworld-together" && !isSameProcess(room.pid, room.processIdentity)) throw new Error("RimWorld runtime is no longer running");
        const response = factorioConsole ? await sendFactorioCommand(room, command, MANAGED_LOG_DIR) : room.gameSlug === "rimworld-together" ? await sendRimworldCommand(room, command, { logFile: room.communityServerId ? path.join(MANAGED_LOG_DIR, `${room.communityServerId}.log`) : null }) : await sendRoomRcon(room, command);
        if (isRconAuthFailure(response)) {
          // A wrong password answers with an ordinary print, so a caller
          // checking only for a thrown error would record this as success.
          console.warn(`[rcon] ${room.gameSlug}:${room.port} rejected our password`);
          json(res, 502, { error: "The game server rejected the control password" });
          return;
        }
        json(res, 200, { ok: true, response });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (rconStillLoading(room, err)) {
          json(res, 503, { error: "The server is still loading. Try the command again in a few seconds.", retryAfterSeconds: 10 });
          return;
        }
        console.warn(`[rcon] ${room.gameSlug}:${room.port} ${command.split(" ")[0]}: ${message}`);
        json(res, 502, { error: message });
      }
      return;
    }

    /*
     * Merge TES3MP admin allowlist names. The platform sends the party leader's
     * real client login name (often not their PlayBound username) before they
     * authenticate so playboundAdmin.lua can promote them.
     */
    const adminsMatch = url.pathname.match(/^\/rooms\/([^/]+)\/admins$/);
    if (req.method === "POST" && adminsMatch) {
      const room = rooms.get(decodeURIComponent(adminsMatch[1]));
      if (!room) {
        json(res, 404, { error: "No such room" });
        return;
      }
      if (room.gameSlug !== "morrowind") {
        json(res, 409, { error: "Only Morrowind/TES3MP rooms take an admin allowlist" });
        return;
      }
      if (!room.cwd) {
        json(res, 409, { error: "Room has no server directory" });
        return;
      }
      const body = await readBody(req);
      const names = Array.isArray(body.names) ? body.names : [];
      const serverDir = path.join(room.cwd, "server");
      const injected = injectPlayboundAdmin(serverDir, names);
      if (!injected.ok) {
        json(res, 400, { error: injected.reason || "Could not update admins" });
        return;
      }
      room.lastActivityAt = Date.now();
      json(res, 200, { ok: true, admins: injected.admins });
      return;
    }

    const tes3mpAccountsMatch = url.pathname.match(/^\/rooms\/([^/]+)\/tes3mp\/accounts$/);
    if (req.method === "GET" && tes3mpAccountsMatch) {
      const room = rooms.get(decodeURIComponent(tes3mpAccountsMatch[1]));
      if (!room) {
        json(res, 404, { error: "No such room" });
        return;
      }
      if (room.gameSlug !== "morrowind" || !room.cwd) {
        json(res, 409, { error: "Not a TES3MP room" });
        return;
      }
      const listed = listTes3mpAccounts(path.join(room.cwd, "server"));
      json(res, 200, { ok: true, ...listed });
      return;
    }

    const tes3mpClaimMatch = url.pathname.match(/^\/rooms\/([^/]+)\/tes3mp\/claim-admin$/);
    if (req.method === "POST" && tes3mpClaimMatch) {
      const room = rooms.get(decodeURIComponent(tes3mpClaimMatch[1]));
      if (!room) {
        json(res, 404, { error: "No such room" });
        return;
      }
      if (room.gameSlug !== "morrowind" || !room.cwd) {
        json(res, 409, { error: "Not a TES3MP room" });
        return;
      }
      const body = await readBody(req);
      const claimed = claimTes3mpAdmin(path.join(room.cwd, "server"), body.accountName);
      if (!claimed.ok) {
        const status = claimed.reason === "ambiguous" || claimed.reason === "no-accounts" ? 409 : 400;
        json(res, status, {
          error:
            claimed.reason === "ambiguous"
              ? "Several accounts are on this server â€” pick which one is yours."
              : claimed.reason === "no-accounts"
                ? "Log into TES3MP first, then claim admin."
                : claimed.reason === "unknown-account"
                  ? "That account has not logged into this server yet."
                  : claimed.reason || "Could not claim admin",
          accounts: claimed.accounts || [],
          adminAccount: claimed.adminAccount || null,
        });
        return;
      }
      room.lastActivityAt = Date.now();
      json(res, 200, {
        ok: true,
        accountName: claimed.accountName,
        accounts: claimed.accounts,
        adminAccount: claimed.adminAccount,
      });
      return;
    }

    // Overlay buttons: /invite <pid> ("Make Ally") and /runstartup.
    const tes3mpCommandMatch = url.pathname.match(/^\/rooms\/([^/]+)\/tes3mp\/command$/);
    if (req.method === "POST" && tes3mpCommandMatch) {
      const room = rooms.get(decodeURIComponent(tes3mpCommandMatch[1]));
      if (!room) {
        json(res, 404, { error: "No such room" });
        return;
      }
      if (room.gameSlug !== "morrowind" || !room.cwd) {
        json(res, 409, { error: "Not a TES3MP room" });
        return;
      }
      const body = await readBody(req);
      const queued = requestTes3mpCommand(path.join(room.cwd, "server"), {
        command: body.command,
        targetPid: body.targetPid,
      });
      if (!queued.ok) {
        const messages = {
          "admin-offline": "Your admin account must be logged into TES3MP.",
          "target-offline": "That player is no longer on the server.",
          self: "You can't make yourself an ally.",
          "unknown-command": "Unknown command.",
        };
        json(res, 400, { error: messages[queued.reason] || queued.reason || "Could not run command" });
        return;
      }
      room.lastActivityAt = Date.now();
      json(res, 200, { ok: true, command: queued.command, targetPid: queued.targetPid });
      return;
    }

    const tes3mpSetHourMatch = url.pathname.match(/^\/rooms\/([^/]+)\/tes3mp\/set-hour$/);
    if (req.method === "POST" && tes3mpSetHourMatch) {
      const room = rooms.get(decodeURIComponent(tes3mpSetHourMatch[1]));
      if (!room) {
        json(res, 404, { error: "No such room" });
        return;
      }
      if (room.gameSlug !== "morrowind" || !room.cwd) {
        json(res, 409, { error: "Not a TES3MP room" });
        return;
      }
      const body = await readBody(req);
      const set = requestTes3mpSetHour(path.join(room.cwd, "server"), body.hour);
      if (!set.ok) {
        json(res, 400, {
          error:
            set.reason === "invalid-hour"
              ? "Hour must be a whole number from 0 to 23 (same as /sethour)."
              : set.reason || "Could not set hour",
        });
        return;
      }
      room.lastActivityAt = Date.now();
      json(res, 200, { ok: true, hour: set.hour });
      return;
    }

    const roomMatch = url.pathname.match(/^\/rooms\/([^/]+)$/);
    if (req.method === "DELETE" && roomMatch) {
      const room = rooms.get(decodeURIComponent(roomMatch[1]));
      if (!room) {
        json(res, 404, { error: "Room not found" });
        return;
      }
      stopRoom(room);
      json(res, 200, { ok: true });
      return;
    }

    json(res, 404, { error: "Not found" });
  } catch (err) {
    console.error(err);
    json(res, 500, { error: "Internal error" });
  }
});

setInterval(() => {
  reapExitedManagedRooms();
  void closeIdleRooms(rooms, {
    limitMs: IDLE_MS,
    count: queryRoomOccupancy,
    stop: room => {
      console.log(`idle-stop ${room.roomId} ${room.gameSlug}:${room.port}`);
      stopRoom(room);
    },
  }).catch(error => console.error("idle check failed", error));
  void watchFrozenRooms(rooms, {
    count: queryRoomOccupancy,
    onFrozen: room => {
      console.warn(`not answering ${room.roomId} ${room.gameSlug}:${room.port}`);
      return askSiteToReconcile();
    },
  }).catch(error => console.error("frozen room check failed", error));
}, 60_000).unref();

/** Run the site's hosting pass now instead of waiting for its 15-minute timer. */
async function askSiteToReconcile() {
  // A private worker's rooms are reported, and acted on, through its fleet parent.
  if (forgeMode || roomScope) return;
  const site = (process.env.PLAYBOUND_SITE_URL || "https://playbound.club").replace(/\/+$/, "");
  await fetch(`${site}/api/cron/community-hosting`, {
    method: "POST", redirect: "error", headers: { authorization: `Bearer ${SECRET}` }, signal: AbortSignal.timeout(55_000),
  }).catch(() => console.warn("Could not ask the site to check a room that stopped answering; its timer will"));
}

let retainingLogs = false;
const retainLogs = async () => {
  if (shuttingDown || retainingLogs) return;
  retainingLogs = true;
  try {
    const result = await retainManagedLogs(MANAGED_LOG_DIR, process.env.HOME || "/var/lib/playbound-host");
    if (!roomScope) await retainAnivLogs();
    if (result.failed) console.warn("Managed log retention could not access one or more private log files");
  } catch { console.warn("Managed log retention unavailable"); }
  finally { retainingLogs = false; }
};
setInterval(() => void retainLogs(), 5 * 60_000).unref();

function shutdown() {
  shuttingDown = true;
  for (const room of [...rooms.values()]) {
    // ANEURISM startup is already persisted and owned by its detached supervisor.
    // Reattach it after restart just as we do an established managed runtime.
    if (!room.communityServerId || (room.gameSlug !== "aneurism-iv" && managedJobs.get(room.communityServerId)?.status === "pending")) stopRoom(room);
  }
  // Let stopRoom's delayed SIGKILL run before the agent exits. Managed rooms
  // are untouched and remain available for reattachment on restart.
  if (forgeMode) forgeServer?.close();
  else server.close();
  setTimeout(() => process.exit(0), 750);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

let forgeServer, forgeLaunchAllowed;
async function prepareAgentState() {
  if (privateFleet && (managedRegistry.read().some(r => privateFleet.has(r.communityServerId)) ||
      [...managedJobs.keys()].some(id => privateFleet.has(id)))) throw new Error("Duplicate private room assignment");
  if (!roomScope) return stopOrphanedPartyRooms();
  roomScope.checkState(partyRegistry.read(), managedRegistry.read(), managedJobs);
}

Promise.resolve().then(prepareAgentState).then(() => recoverManagedRooms()).then(() => {
  if (!roomScope) roomNetwork.recover();
  if (forgeMode) {
    return import("./forgeRuntime.js").then(async ({ launchForge }) => {
      forgeServer = await launchForge({
        guard(check) { forgeLaunchAllowed = check; },
        find(id) {
          reapExitedManagedRooms();
          return rooms.get(byManaged.get(id));
        },
        async start(plan) {
          const id = plan.communityServerId;
          managedJobs.set(id, {status:"pending",gameSlug:plan.gameSlug,startedAt:Date.now()});
          try {
            const result = await startRoom(plan);
            if (result.error) throw Error("Room startup failed");
            managedJobs.set(id, {status:"running",gameSlug:plan.gameSlug,at:Date.now()});
            return result;
          } catch (error) {
            managedJobs.set(id, {status:"failed",gameSlug:plan.gameSlug,at:Date.now()});
            throw error;
          }
        },
        async stop(room) {
          const failure = await stopManagedRoom(room);
          if (failure) throw Error(failure.error);
          managedJobs.set(room.communityServerId, {status:"stopped",at:Date.now()});
        },
        healthy(room) {
          if (room.gameSlug === "aneurism-iv") return anivStatus(room)?.ready === true;
          const protocol = recipes[room.gameSlug].protocol;
          return isSameProcess(room.pid, room.processIdentity) &&
            (protocol === "both" ? ["tcp","udp"] : [protocol]).every(p => isLinuxPortBound(room.port, p));
        },
        metrics:roomMetrics, occupancy:queryRoomOccupancy,
      });
    });
  }
  const checkUpdates = () => {
    if (!shuttingDown) void installationUpdates.tick().catch(() => console.error("Installation update coordinator needs inspection"));
  };
  if (!roomScope) {
    checkUpdates();
    setInterval(checkUpdates, 15_000).unref();
  }
  const checkDailyReleases = () => {
    if (!shuttingDown) void dailyInstallationUpdates.tick().catch(() => console.error("Daily installation update state needs inspection"));
    if (!shuttingDown) void installationFailureReporter.tick().catch(() => console.error("Installation failure telemetry delivery will retry"));
  };
  if (!roomScope) {
    checkDailyReleases();
    setInterval(checkDailyReleases, 60_000).unref();
  }
  if (roomScope && process.env.PLAYBOUND_PRIVATE_SOCKET === "1") {
    // The service manager owns the parent directory and its group membership.
    const socket = "/run/playbound-private/" + roomScope.id + "/agent.sock";
    server.listen(socket, () => fs.chmodSync(socket, 0o660));
    return;
  }
  server.listen(PORT, BIND_ADDRESS, () => {
    console.log(`PlayBound game-host listening on :${PORT} ip=${PUBLIC_IP || "unset"}`);
    console.log("installed:", listInstalled());
  });
}).catch((error) => {
  console.error("Cannot safely recover managed runtimes:", error);
  process.exit(1);
});
