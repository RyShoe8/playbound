"use strict";

const path = require("node:path");
const os = require("node:os");
const { randomUUID } = require("node:crypto");
const { errorMonitor } = require("node:events");
const childProcess = require("node:child_process");

const root = path.resolve(__dirname, "..").replaceAll("\\", "/") + "/";
const origins = new WeakMap();

// Windows can throw "spawn UNKNOWN" synchronously without populating err.path.
// Associate the target with THIS error, never the last process started globally.
function spawn(file, ...args) {
  let child;
  try {
    child = childProcess.spawn(file, ...args);
  } catch (err) {
    if (err instanceof Error) origins.set(err, { file });
    throw err;
  }
  // Asynchronous spawn failures have only Node internals in their stack. Keep
  // the caller until spawn succeeds, without consuming the normal error event.
  const origin = { file };
  Error.captureStackTrace(origin, spawn);
  const remember = err => { if (err instanceof Error) origins.set(err, origin); };
  child.once(errorMonitor, remember);
  child.once("spawn", () => child.removeListener(errorMonitor, remember));
  return child;
}

function framesFor(stack) {
  const frames = [];
  for (const line of String(stack || "").slice(0, 8000).split("\n")) {
    if (!/^\s*at /.test(line)) continue;
    const normalized = line.replaceAll("\\", "/");
    const start = normalized.lastIndexOf(root);
    if (start < 0) continue;
    const frame = normalized.slice(start + root.length).replace(/\)$/, "");
    if (frame.length > 160 || frame.startsWith("services/crashDiagnostics.js:")) continue;
    if (/^(?:[\w@.-]+\/)*[\w.-]+\.[cm]?js:\d+:\d+$/.test(frame) && !frame.includes("..")) frames.push(frame);
    if (frames.length === 6) break;
  }
  return frames;
}

function executable(file) {
  const name = typeof file === "string" && path.win32.basename(file);
  return name && /^[\w .()+-]{1,100}$/.test(name) ? name : undefined;
}

function safeMessage(err) {
  const text = String(err?.message || err || "Unknown error").split(/\r?\n/)[0];
  if (/^Command failed/i.test(text)) return "Command failed";
  if (/Cannot find module/i.test(text)) return "Cannot find module";
  return text.replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/(?:[a-z]:[\\/]|\\\\|\/)[^\n]*/i, "[path]")
    .replace(/(?:--\S+|bearer\s+|(?:token|password|secret|authorization|api[_-]?key)\s*[:=]).*/i, "[redacted]")
    .slice(0, 500);
}

function describeError(err, phase, { packaged, activity = [] } = {}) {
  const origin = origins.get(err);
  const isSpawn = !!origin || /^spawn(?:Sync)?\b/.test(err?.syscall || "") || /^spawn(?:Sync)?\s/i.test(err?.message || "");
  const nativeCode = /^[A-Z0-9_]{1,48}$/.test(err?.code || "") ? err.code : null;
  const code = isSpawn ? "SPAWN_" + (nativeCode || "UNKNOWN")
    : /Cannot find module/i.test(err?.message || "") ? "MODULE_NOT_FOUND" : nativeCode || "UNCAUGHT_EXCEPTION";
  const exeBasename = isSpawn ? executable(origin?.file || err?.path || err?.exeBasename) : undefined;
  return {
    crashId: randomUUID(), phase, code, exeBasename,
    message: isSpawn ? "Could not start " + (exeBasename || "a child process") + " (" + (nativeCode || "UNKNOWN") + ")" : safeMessage(err),
    diagnostics: {
      at: new Date().toISOString(),
      kind: /^[A-Za-z]+Error$/.test(err?.name || "") ? err.name : "Error",
      syscall: isSpawn ? "spawn" : /^[a-zA-Z_]{1,32}$/.test(err?.syscall || "") ? err.syscall : undefined,
      errno: Number.isInteger(err?.errno) ? err.errno : undefined,
      frames: framesFor(origin?.stack || err?.stack),
      uptimeSec: Math.floor(process.uptime()),
      rssMB: Math.round(process.memoryUsage().rss / 1048576),
      freeMB: Math.round(os.freemem() / 1048576),
      electron: process.versions.electron, node: process.versions.node,
      packaged, activity,
    },
  };
}

// A short in-memory timeline, sent only on failure. Never retain event payloads,
// user-entered text, command arguments, URLs or account identifiers.
function activityTrail() {
  const rows = [];
  function note(action, slug, edition) {
    if (!/^[a-z][a-z_]{1,39}$/.test(action)) return;
    const ids = [slug, edition].filter(v => typeof v === "string" && /^[a-z0-9][a-z0-9_-]{0,49}$/.test(v));
    rows.push({ action: [action, ...ids].join(" "), time: process.uptime() });
    if (rows.length > 8) rows.shift();
  }
  function recent() {
    const now = process.uptime();
    return rows.filter(row => now - row.time <= 300)
      .map(row => Math.floor(now - row.time) + "s ago  " + row.action);
  }
  return { note, recent, clear: () => { rows.length = 0; } };
}

// A legacy crash occurred on a different run. Keep its own clock and frames
// without attributing this process's uptime, versions or memory to the failure.
function replayDetails(raw) {
  if (raw.crashId) return raw;
  const info = describeError(raw, raw.phase);
  const { frames, syscall, errno } = info.diagnostics;
  info.diagnostics = { at: raw.at, frames, syscall, errno, activity: [] };
  return info;
}

module.exports = { spawn, describeError, replayDetails, activityTrail };
