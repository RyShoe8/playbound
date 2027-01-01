/**
 * bootstrap.js — Electron entry before main.js.
 *
 * Catches MODULE_NOT_FOUND / other load failures that would otherwise kill the
 * process before telemetry exists, writes last-crash.json, and best-effort
 * POSTs an `error` event so Admin auto-bugs still fire.
 */
"use strict";

/*
 * Suppress EPIPE on stdout/stderr.
 *
 * On Linux the launcher often outlives the terminal / shell that started it.
 * Once that parent exits the stdio pipes break and any console.log / .error
 * throws an uncaught EPIPE — harmless for a GUI app but reported as a crash.
 * Swallowing the error on the stream itself prevents it from ever reaching
 * the uncaughtException handler.
 */
for (const stream of [process.stdout, process.stderr]) {
  if (stream && typeof stream.on === "function") {
    stream.on("error", (err) => {
      if (err && err.code === "EPIPE") return; // harmless — parent pipe gone
      throw err; // re-throw anything else
    });
  }
}

const fs = require("fs");
const path = require("path");
const { app, dialog } = require("electron");
if (require("./services/preview").preview && (app.isPackaged || !process.env.PLAYBOUND_SMOKE_ROOT)) {
  // Resolve before the instance lock and core paths.
  app.setName("PlayBound Preview");
  const root = path.join(app.getPath("appData"), "PlayBound Preview");
  fs.mkdirSync(root, { recursive: true });
  app.setPath("userData", root);
  app.setPath("sessionData", root);
}

const DEFAULT_API_BASE = "https://playbound.club";
// Bootstrap is the sole owner of process errors, even after main has loaded.
let runtime;
const reported = new Set();

function crashFilePath() {
  try {
    return path.join(app.getPath("userData"), "last-crash.json");
  } catch {
    return null;
  }
}

function readApiBase() {
  try {
    const settingsPath = path.join(app.getPath("userData"), "settings.json");
    const raw = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    const base = String(raw.apiBase || "").replace(/\/$/, "");
    if (base) return base;
  } catch {
    /* ignore */
  }
  return DEFAULT_API_BASE;
}

function classifyError(err) {
  const message = err?.message || String(err || "Unknown error");
  const code =
    err?.code === "MODULE_NOT_FOUND" || /Cannot find module/i.test(message)
      ? "MODULE_NOT_FOUND"
      : err?.code || "UNCAUGHT_EXCEPTION";
  return { code, message: String(message).slice(0, 1000) };
}

function writeLastCrash(payload) {
  const file = crashFilePath();
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), "utf8");
  } catch {
    /* ignore */
  }
}

async function postErrorTelemetry(payload) {
  try {
    const version = (() => {
      try {
        return app.getVersion();
      } catch {
        return "unknown";
      }
    })();
    const body = {
      event: "error",
      properties: {
        ...payload,
        source: "launcher",
        launcherVersion: version,
        platform: ({ win32: "windows", darwin: "macos" })[process.platform] || process.platform,
        osVersion: require("node:os").release(),
        architecture: process.arch,
      },
      timestamp: new Date().toISOString(),
      sessionId: `crash-${Date.now()}`,
      anonymousId: `crash-${process.pid}-${Date.now()}`,
    };
    const response = await fetch(`${readApiBase()}/api/telemetry`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": `playbound-launcher/${version} (${process.platform}; ${process.arch})`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    return response;
  } catch {
    /* best effort */
  }
}

function reportCrash(err, phase = "startup") {
  console.error("[" + phase + "]", err);
  if (reported.size >= 5) return;
  let payload;
  try {
    payload = require("./services/crashDiagnostics").describeError(err, phase, {
      packaged: app.isPackaged, activity: runtime?.recentActivity(),
    });
  } catch {
    // Even a missing diagnostic module must not break the startup reporter.
    payload = { code: classifyError(err).code, message: "Launcher error", phase };
  }
  const key = [phase, payload.code, payload.diagnostics?.frames[0], payload.message].join("|");
  if (reported.has(key)) return;
  reported.add(key);
  const record = {
    ...payload, at: new Date().toISOString(),
    stack: String(err?.stack || "").slice(0, 4000) || null,
    pending: true,
  };
  writeLastCrash(record);
  // Only the sanitized payload goes on the wire. Main has the normal authenticated
  // client and offline queue. A module-load failure still has a separate way out.
  const delivery = runtime ? runtime.error(payload) : postErrorTelemetry(payload);
  void delivery.then(result => {
    if (!result?.ok && !result?.queued) return;
    const file = crashFilePath();
    if (!file) return;
    const latest = JSON.parse(fs.readFileSync(file, "utf8"));
    if (latest.at === record.at && latest.crashId === record.crashId) {
      writeLastCrash({ ...record, pending: false });
    }
  }).catch(() => { /* Leave the pending record for the next startup. */ });
}

process.on("uncaughtException", (err) => {
  reportCrash(err, "uncaughtException");
});

process.on("unhandledRejection", (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  reportCrash(err, "unhandledRejection");
});

try {
  if (process.argv?.length === 2 && process.argv[1] === "--playbound-install-streaming" &&
      process.platform === "win32" && app.isPackaged && !process.env?.PORTABLE_EXECUTABLE_FILE) {
    // Run without creating a window, taking the launcher lock or signing in.
    app.disableHardwareAcceleration();
    app.whenReady().then(() => require("./services/streaming/installer").provision(app.getPath("temp")))
      .then(code => app.exit(code), () => app.exit(3));
  } else if (process.argv?.includes("--playbound-stream")) {
    app.disableHardwareAcceleration();
    app.whenReady().then(()=>require("./services/streaming/bridge").runBridge(app,require("electron").safeStorage))
      .catch(()=>app.exit(1));
  } else runtime = require("./main.js");
} catch (err) {
  reportCrash(err, "startup");
  const { message } = classifyError(err);
  const show = () => {
    try {
      dialog.showErrorBox(
        "PlayBound failed to start",
        `${message}\n\nPlease reinstall from playbound.club or check for updates again.`
      );
    } catch {
      /* ignore */
    }
    try {
      app.quit();
    } catch {
      process.exit(1);
    }
  };
  if (app.isReady()) show();
  else app.whenReady().then(show).catch(() => process.exit(1));
}
