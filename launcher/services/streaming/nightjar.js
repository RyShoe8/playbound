"use strict";
const path = require("node:path");
const fs = require("node:fs");
const { execFile, spawn } = require("node:child_process");
const { createHash } = require("node:crypto");

const VERSION = "8.3.1";
const ID = /^[a-f0-9]{8,64}(?:-[a-f0-9]{1,16})*$/i;
function validId(v) {
  return typeof v === "string" && v.length <= 80 && ID.test(v);
}
function executable() {
  if (process.platform !== "win32") throw Error("Nightjar control requires Windows.");
  for (const root of [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs"),
    process.env.ProgramFiles,
  ]) {
    if (!root) continue;
    const exe = path.join(root, "Nightjar", "nightjar.exe");
    if (fs.existsSync(exe) && fs.realpathSync(exe).toLowerCase() === exe.toLowerCase()) return exe;
  }
  throw Error("Install Nightjar 8.3.1 on this PC, then pair it with the host in Nightjar.");
}
async function fingerprint(file) {
  const hash = createHash("sha256");
  for await (const buffer of fs.createReadStream(file)) hash.update(buffer);
  return hash.digest("hex");
}
function runOptions() {
  const env = {};
  for (const key of [
    "SystemRoot",
    "WINDIR",
    "APPDATA",
    "LOCALAPPDATA",
    "USERPROFILE",
    "TEMP",
    "TMP",
    "ProgramFiles",
    "ProgramData",
    "SystemDrive",
    "HOMEDRIVE",
    "HOMEPATH",
    "USERNAME",
    "USERDOMAIN",
    "COMSPEC",
    "PROCESSOR_ARCHITECTURE",
  ])
    if (process.env[key]) env[key] = process.env[key];
  return { shell: false, windowsHide: true, env };
}
function parseReply(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error("Nightjar did not return a status. Reopen it and check pairing.");
  }
  if (data?.interface !== 1 || data.nightjar !== VERSION)
    throw Error("This launcher requires Nightjar " + VERSION + ".");
  if (!data.ok && data.error?.code === "no_identity")
    throw Object.assign(Error("Pair this computer first."), { code: "NO_IDENTITY" });
  if (!data.ok)
    throw Error(
      {
        busy: "Nightjar is busy.",
        unpaired: "Pair this PC again in Nightjar.",
        locked: "Unlock Nightjar first.",
        away: "The streaming PC is offline.",
      }[data.error?.code] || "Nightjar is unavailable.",
    );
  return data;
}
function query(file, args) {
  return new Promise((resolve, reject) =>
    execFile(
      file,
      ["json", ...args],
      { ...runOptions(), timeout: 9000, maxBuffer: 2 * 1024 * 1024 },
      (err, out) => {
        try {
          if (err && !out) throw Error("Could not start Nightjar. Check the installation.");
          resolve(parseReply(out));
        } catch (e) {
          reject(e);
        }
      },
    ),
  );
}
function entry(result) {
  if (result.live !== true || !Array.isArray(result.games))
    throw Error("Nightjar needs a live connection to the gaming PC.");
  const apps = result.games.filter((g) => g.name === "PlayBound" && !g.hidden && validId(g.uuid));
  if (apps.length !== 1)
    throw Error("Create exactly one visible Rubylight application named PlayBound on the gaming PC.");
  return apps[0].uuid;
}
function profile(host, app) {
  if (!validId(host) || !validId(app)) throw Error("Select the paired PC and PlayBound application again.");
  // Inherit resolution, codec, bitrate and refresh from Nightjar, including
  // high refresh displays. A disconnect must never quit the actual game.
  return ["--display-mode", "fullscreen", "--no-quit-after", "stream", host, app];
}
function stats(stream) {
  const live = stream?.live;
  if (!live) return null;
  const clean = (value) =>
    Number.isFinite(value) && value >= 0 && value < 1e7 ? Math.round(value * 100) / 100 : null;
  return {
    width: clean(stream.width),
    height: clean(stream.height),
    targetFps: clean(stream.fps),
    shownFps: clean(live.shown_fps),
    receivedFps: clean(live.received_fps),
    mbps: clean(live.mbps),
    hostMs: clean(live.host_ms),
    decodeMs: clean(live.decode_ms),
    rttMs: clean(live.network_ms),
    lossPct: clean(live.loss_percent),
    codec: ["H.264", "H264", "HEVC", "AV1", "H.265"].includes(stream.codec) ? stream.codec : null,
  };
}
async function discover() {
  const file = executable();
  const result = await query(file, ["hosts"]);
  return (result.hosts || [])
    .filter((h) => validId(h.id) && h.state === "on")
    .map((h) => ({ id: h.id, name: String(h.name).slice(0, 100) }));
}
async function openPairing() {
  const file = executable();
  const state = await query(file, ["state"]);
  if (state.stream || state.starting) throw Error("Finish the active Nightjar stream first.");
  if (state.open) return;
  await new Promise((resolve, reject) => {
    const child = spawn(file, [], { ...runOptions(), windowsHide: false, stdio: "ignore", detached: true });
    child.once("error", () => reject(Error("Could not open Nightjar.")));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
async function bind(host) {
  const file = executable();
  if (!validId(host)) throw Error("Select your paired PC.");
  const result = await query(file, ["games", host]);
  if (result.host !== host) throw Error("Computer identity changed. Pair again.");
  return { host, app: entry(result), fingerprint: await fingerprint(file) };
}
function verifyLiveTarget(result, binding, resume) {
  if (result.host !== binding.host || entry(result) !== binding.app)
    throw Error("The PlayBound entry changed. Pair again.");
  const running = result.games.filter((game) => game.running);
  if (resume) {
    if (running.length !== 1 || running[0].uuid !== binding.app)
      throw Error("The original PlayBound stream is no longer running.");
  } else if (running.length) throw Error("The host already has a running stream.");
}
async function prepare(binding, resume = false) {
  const file = executable();
  if (!binding || (await fingerprint(file)) !== binding.fingerprint)
    throw Object.assign(Error("Open Devices and verify this Nightjar installation."), { code: "INSTALL_CHANGED" });
  const state = await query(file, ["state"]);
  if (state.stream || state.starting)
    throw Object.assign(Error("Finish the active Nightjar stream first."), {
      code: "CLIENT_BUSY",
    });
  const games = await query(file, ["games", binding.host]);
  verifyLiveTarget(games, binding, resume);
  return file;
}
function start(file, binding, receive, ended) {
  const child = spawn(file, profile(binding.host, binding.app), {
    ...runOptions(),
    windowsHide: false,
    stdio: "ignore",
  });
  let done = false,
    monitor,
    seen = false,
    missing = 0;
  const finish = (reason) => {
    if (!done) {
      done = true;
      monitor?.kill();
      ended(reason);
    }
  };
  child.once("error", () => finish("Nightjar could not start."));
  child.once("exit", () => finish("Nightjar closed."));
  monitor = spawn(file, ["json", "state", "--watch"], { ...runOptions(), stdio: ["ignore", "pipe", "ignore"] });
  monitor.once("error", () => finish("Nightjar status unavailable."));
  monitor.once("exit", () => finish("Nightjar status stopped."));
  let buffer = "";
  monitor.stdout.setEncoding("utf8");
  monitor.stdout.on("data", (chunk) => {
    if (done) return;
    buffer += chunk;
    if (buffer.length > 262144) return finish("Nightjar status was too large.");
    let line;
    while ((line = buffer.indexOf("\n")) >= 0 && !done) {
      const part = buffer.slice(0, line);
      buffer = buffer.slice(line + 1);
      try {
        const stream = parseReply(part).stream;
        if (!stream) {
          if (seen && ++missing > 10) finish("The stream disconnected.");
          continue;
        }
        if (stream.host !== binding.host || stream.game !== binding.app)
          return finish("A different Nightjar session was detected.");
        seen = true;
        missing = 0;
        const summary = stats(stream);
        if (summary) receive(summary);
      } catch {
        finish("Could not read Nightjar status.");
      }
    }
  });
  // This child is only the read-only status monitor. Never issue a global
  // disconnect, kill the player process or touch other Nightjar windows.
  return () => {
    done = true;
    monitor.kill();
  };
}
module.exports = {
  verifyLiveTarget,
  VERSION,
  parseReply,
  profile,
  validId,
  stats,
  entry,
  openPairing,
  discover,
  bind,
  prepare,
  start,
  executable,
  runOptions,
};
