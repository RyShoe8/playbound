"use strict";
const fs = require("node:fs");
const path = require("node:path");
const nightjar = require("./nightjar");
const bridge = require("./bridge");
const { controllerSlots, waitForController } = require("./controller");

const installHost = "https://github.com/RamazanKara/Rubylight/releases/tag/v8.3.1";
const installClient = "https://github.com/RamazanKara/nightjar/releases/tag/v8.3.1";
async function waitForKey(dir) {
  // A second Electron process can only decrypt after Chromium persists the key.
  for (let retry = 0; ; retry++) {
    try {
      if (JSON.parse(fs.readFileSync(path.join(dir, "Local State"), "utf8")).os_crypt?.encrypted_key) break;
    } catch {
      /* A new profile can still be writing its first preferences. */
    }
    if (retry >= 30) throw Error("Restart PlayBound to finish initializing Windows secure storage.");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
function bridgeCommand(app, portable = process.env.PORTABLE_EXECUTABLE_FILE) {
  const args = app.isPackaged ? "" : ' "' + app.getAppPath() + '"';
  // Portable builds extract into a different temporary directory each run.
  const file = app.isPackaged && portable ? portable : process.execPath;
  if (!path.isAbsolute(file) || /["\r\n]/.test(file) || !file.toLowerCase().endsWith(".exe"))
    throw Error("Invalid Windows launcher path.");
  return '"' + file + '"' + args + " --playbound-stream";
}
function serverInfo(xml, port) {
  const host = /<uniqueid>([^<]+)<\/uniqueid>/i.exec(xml)?.[1];
  const version = /<RustHostVersion>([^<]+)<\/RustHostVersion>/i.exec(xml)?.[1];
  if (!nightjar.validId(host) || version !== nightjar.VERSION) return null;
  return { host, version, consoleUrl: "https://localhost:" + (port + 1) + "/" };
}
async function rubylightActive() {
  if (process.platform !== "win32") return null;
  for (const port of [47989, 48589]) {
    try {
      const r = await fetch("http://127.0.0.1:" + port + "/serverinfo", {
        redirect: "error",
        signal: AbortSignal.timeout(2500),
      });
      if (!r.ok) continue;
      const info = serverInfo(await r.text(), port);
      if (info) return info;
    } catch {
      /* Rubylight may be installed alongside Sunshine. */
    }
  }
  return null;
}
function proof({ host, app }, key) {
  return require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify([host.toLowerCase(), app.toLowerCase(), key]))
    .digest("hex");
}
function nativeStreaming({ app, storage, settings, dialog, shell, register, ownerBusy, devices }) {
  let enrollment;
  const dir = app.getPath("userData");
  const file = path.join(dir, "stream-pairs.dat");
  const available = () =>
    process.platform === "win32" &&
    settings().launcherToken &&
    settings().localLibraryUser &&
    storage.isEncryptionAvailable();
  const account = () => {
    if (!available()) throw Error("Sign in to PlayBound on Windows to pair your PCs.");
    return String(settings().localLibraryUser);
  };
  function read() {
    if (!fs.existsSync(file)) return {};
    try {
      return JSON.parse(storage.decryptString(fs.readFileSync(file)));
    } catch {
      throw Error("Unable to read stream settings. Check your Windows account.");
    }
  }
  function current() {
    return available() ? read()[account()] || {} : {};
  }
  function save(data, id) {
    if (id !== account()) throw Error("Sign in again before pairing.");
    const all = read();
    all[id] = data;
    fs.writeFileSync(file + ".new", storage.encryptString(JSON.stringify(all)), { mode: 0o600 });
    fs.renameSync(file + ".new", file);
  }
  function paired(role, deviceId) {
    return current()[role]?.find((pair) => pair.deviceId === deviceId);
  }
  function remember(role, pair, id) {
    const saved = current();
    // Relinking a device replaces its old entry. A native identity can
    // only be mapped to one PlayBound PC per account.
    const identity = role === "host" ? "client" : "host";
    const others = (saved[role] || []).filter(
      (item) => item.deviceId !== pair.deviceId && item[identity] !== pair[identity],
    );
    save({ ...saved, [role]: [...others, pair] }, id);
  }
  function roles() {
    try {
      const pair = current();
      return { rubylightHost: !!pair.host?.length, nightjarClient: !!pair.client?.length };
    } catch {
      return { rubylightHost: false, nightjarClient: false };
    }
  }
  async function confirmed(message, detail, yes) {
    return (
      (
        await dialog.showMessageBox({
          type: "question",
          buttons: ["Cancel", yes],
          defaultId: 0,
          cancelId: 0,
          message,
          detail,
        })
      ).response === 1
    );
  }
  async function command(action, params = {}) {
    if (action === "guest") {
      let url;
      try {
        url = new URL(params.url);
      } catch {
        throw Error("Paste the complete Rubylight invitation.");
      }
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        !/^\/guest\/?$/.test(url.pathname) ||
        !/^#[0-9a-f]{32}$/i.test(url.hash)
      )
        throw Error("Use a secure Rubylight guest invitation.");
      if (
        await confirmed(
          "Open " + url.host + "?",
          "Only join a computer you trust. Your browser connects directly to the host.",
          "Open stream",
        )
      )
        await shell.openExternal(url.href);
      return {};
    }
    if (action === "console" || action === "hostDownload" || action === "clientDownload" || action === "guests") {
      const url =
        action === "console"
          ? (await rubylightActive())?.consoleUrl || installHost
          : action === "guests"
            ? "https://rubylight.de/docs/browser-guests/"
            : action === "hostDownload"
              ? installHost
              : installClient;
      await shell.openExternal(url);
      return {};
    }
    if (action === "status") {
      if (!available()) return { supported: false };
      const saved = current();

      return {
        supported: true,
        command: bridgeCommand(app),
        host: (saved.host || []).map((p) => p.deviceId),
        client: (saved.client || []).map((p) => p.deviceId),
        clientInstalled: (() => {
          try {
            return !!nightjar.executable();
          } catch {
            return false;
          }
        })(),
        hostRunning: Boolean(await rubylightActive()),
      };
    }
    const id = account();
    if (action === "cancelPair") {
      enrollment?.close();
      return {};
    }
    if (ownerBusy() || enrollment) throw Error("Finish the current stream or pairing first.");
    if (action === "forget") {
      const saved = current();
      const keep = (pair) => pair.deviceId !== params.deviceId;
      save({ host: (saved.host || []).filter(keep), client: (saved.client || []).filter(keep) }, id);
      await register();
      return {};
    }
    if (action === "discover") {
      if (
        !(await confirmed(
          "Read paired PCs from Nightjar?",
          "Use the official Nightjar 8.3.1 installation. Only the paired computer and PlayBound entry you choose will be remembered.",
          "Find PCs",
        ))
      )
        return {};
      return { hosts: await nightjar.discover() };
    }
    const peer = (await devices()).find((d) => d.deviceId === params.deviceId && d.platform === "windows");
    if (!peer) throw Error("Choose another Windows PC from your PlayBound account.");
    if (action === "bind") {
      const binding = await nightjar.bind(params.host);
      if (
        !(await confirmed(
          "Use Nightjar for " + peer.name + "?",
          "Confirm this is the same computer you paired in Nightjar. Nightjar will open fullscreen when you start Remote Play.",
          "Connect",
        ))
      )
        return {};
      remember("client", { ...binding, deviceId: peer.deviceId }, id);
    } else if (action === "enroll") {
      const info = await rubylightActive();
      if (!info) throw Error("Start Rubylight 8.3.1 on this PC first.");
      await waitForKey(dir);
      if (settings().remotePlayHost === false) throw Error("Turn on hosting for this computer first.");
      if (
        !(await confirmed(
          "Trust " + peer.name + " to stream this desktop?",
          "Use only your own paired PC. Rubylight can share the entire display, PC audio and control of this computer. Close private apps. Open the PlayBound entry in Nightjar within 90 seconds. Pairing is separate from PlayBound and must be revoked in Rubylight too.",
          "Allow pairing",
        ))
      )
        return {};
      if (account() !== id || ownerBusy() || enrollment) throw Error("Pairing interrupted. Try again.");
      const controller = params.controller === true;
      const before = controller ? await controllerSlots(app) : null;
      if (ownerBusy() || enrollment || account() !== id) throw Error("Pairing interrupted.");
      enrollment = bridge.listen(bridge.credentials(dir, storage), null, 90000);
      try {
        const { client, app: entry, socket } = await enrollment.ready;
        if (controller)
          await waitForController(
            before,
            () => controllerSlots(app),
            () => socket.destroyed,
          );
        if (
          !(await confirmed(
            "Did you start PlayBound from " + peer.name + "?",
            "Check the picture, sound and controller in Nightjar. Confirm only if you started this test. The test stream will close.",
            "Save this pair",
          ))
        )
          return {};
        if (socket.destroyed) throw Error("Nightjar disconnected before pairing was confirmed.");
        remember("host", { client, app: entry, host: info.host, deviceId: peer.deviceId, controller }, id);
      } catch (error) {
        if (error.message === "HOST_CONTROLLER_UNAVAILABLE")
          throw Error(
            "No single new Xbox-compatible pad detected. Enable controller access in Rubylight and press a button in Nightjar.",
          );
        throw error;
      } finally {
        enrollment.close();
        enrollment = null;
      }
    } else throw Error("Unknown streaming command.");
    await register();
    return {};
  }
  function hostReady(deviceId) {
    return !enrollment && settings().remotePlayHost !== false && !!paired("host", deviceId);
  }
  async function preflight(row, ticket) {
    const binding = paired("host", row.clientDeviceId);
    if (
      !hostReady(row.clientDeviceId) ||
      !binding?.host ||
      binding.host !== (await rubylightActive())?.host ||
      proof(binding, row.requestKey) !== row.targetProof
    )
      throw Error("HOST_NOT_PAIRED");
    if (binding.controller) ticket.controllerMask = await controllerSlots(app);
  }
  async function accept(ticket, onDisconnect) {
    const binding = paired("host", ticket.request.clientDeviceId);
    if (ticket.cancelled || !hostReady(ticket.request.clientDeviceId)) throw Error("HOST_NOT_PAIRED");
    const link = (ticket.bridge = bridge.listen(bridge.credentials(dir, storage), binding));
    const { socket } = await link.ready;
    socket.once("close", () => {
      if (!ticket.cancelled) onDisconnect();
    });
    if (ticket.controllerMask != null)
      await waitForController(
        ticket.controllerMask,
        () => controllerSlots(app),
        () => ticket.cancelled || socket.destroyed,
      );
    if (socket.destroyed || !hostReady(ticket.request.clientDeviceId)) throw Error("HOST_NOT_PAIRED");
  }
  async function prepare(deviceId, resuming) {
    const binding = paired("client", deviceId);
    if (!binding || binding.deviceId !== deviceId)
      throw Error("Open Devices and link this PC to its paired Nightjar host.");
    if (
      resuming &&
      (resuming.host !== binding.host ||
        resuming.app !== binding.app ||
        resuming.fingerprint !== binding.fingerprint)
    )
      throw Error("This PC pairing changed. Check the game on the host.");
    const exe = await nightjar.prepare(binding, !!resuming);
    return { binding, exe };
  }
  return {
    command,
    roles,
    hostReady,
    accept,
    prepare,
    proof,
    preflight,
    start: nightjar.start,
    cancelPair: () => enrollment?.close(),
  };
}
module.exports = { bridgeCommand, nativeStreaming, serverInfo, proof, waitForKey };
