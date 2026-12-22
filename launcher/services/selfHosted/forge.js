"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");
const { promisify } = require("node:util");
const run = promisify(require("node:child_process").execFile);
const { verify, ensurePackage } = require("./nativePackage");

// Pin the approved Windows service in the
// shipped launcher. IPC, API responses and user settings cannot set these.
const release = require("./forgeRelease.json");
function valid(r) {
  return (
    !!r &&
    /^[a-f0-9]{64}$/i.test(r.digest) &&
    /^[a-f0-9]{40}$/i.test(r.signer) &&
    /^https:\/\/mirror\.playbound\.club\/[a-zA-Z0-9_/-]+\/PlayBoundPilot\.exe$/.test(
      r.url,
    )
  );
}
async function prepareHost(r, root, progress) {
  if (!valid(r)) throw Error("No approved Windows host package is available.");
  const dir = path.join(root, "pilot"),
    file = path.join(dir, "PlayBoundPilot.exe");
  await fs.mkdir(dir, { recursive: true });
  // Removal also needs this helper. Only game staging requires full install space.
  progress("Checking the signed PlayBound service");
  await ensurePackage(file, r.digest, async (partial) => {
    progress("Downloading the PlayBound service from mirror.playbound.club");
    await run(
      path.join(process.env.SystemRoot, "System32", "curl.exe"),
      [
        "-q",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "-fsSL",
        "--max-time",
        "300",
        "-o",
        partial,
        r.url,
      ],
      { windowsHide: true },
    );
  });
  await verify(file, r.digest);
}
function linkedHost(native, send) {
  const list = () => send({ op: "list" });
  let current;
  function pilot(state) {
    if (!state?.service || state.forge || state.paired) return null;
    return { upgradeAvailable: native.upgradeAvailable === true, idle: !state.strategyActive && !state.ddnetActive && !state.teeActive &&
      !!state.rooms?.length && state.rooms.every(r => r.state === "stopped") };
  }
  async function installed() {
    const status = await native.status();
    if (!status) return false;
    if (!status.forge)
      throw Error(
        "Open My Servers and upgrade the Windows test service to Forge.",
      );
    if (!status.paired) return false;
    const access = await list();
    if (!access.machines.some((m) => m.id === status.paired))
      throw Error(
        "This PC is linked to another account or has been revoked. Disconnect it locally before relinking.",
      );
    current = status.paired;
    return true;
  }
  async function disconnect() {
    const id = (await native.status())?.paired || current;
    let offline = false;
    if (id) {
      try {
        const account = await list();
        if (account.machines.some((m) => m.id === id))
          await send({ op: "disconnect", id });
      } catch {
        offline = true;
      }
    }
    if (await native.status()) await native.unlink();
    current = null;
    if (offline)
      throw Error(
        "This PC was unlinked locally. Check My Servers when online and disconnect its entry to release the machine slot.",
      );
  }
  return {
    ...native,
    forge: true,
    installed,
    disconnect,
    pilot,
    async install(progress, upgrade = false) {
      const state = await native.status();
      if (upgrade) {
        const candidate = pilot(state);
        if (!candidate?.upgradeAvailable) throw Error("Forge upgrade unavailable. Check for a launcher update.");
        if (!candidate.idle) throw Error("Stop all test servers before upgrading to Forge.");
      } else if (await installed()) return;
      const account = await list();
      if (account.forgeEnrollment === false)
        throw Error("New Forge connections are closed.");
      if (upgrade && (account.forgeEnrollment !== true || !Number.isInteger(account.limit) || !Array.isArray(account.machines)))
        throw Error("Could not verify your Forge subscription.");
      if (account.machines.length >= account.limit)
        throw Error(
          "Disconnect a machine or increase your allowance before installing.",
        );
      if (upgrade) {
        await native.repair(progress, true);
        if (!(await native.status())?.forge) throw Error("Forge upgrade could not be verified.");
      } else if (!state?.forge) await native.install(progress);
      progress("Connecting this Windows service to your PlayBound account");
      const { token } = await send({ op: "issue" });
      if (!/^[a-f0-9]{64}$/.test(token))
        throw Error("Enrollment expired. Try again.");
      await native.pair(token);
      if (!(await installed()))
        throw Error("Pairing could not be verified. Check My Servers.");
    },
    async command(action) {
      if (!(await installed())) throw Error("Connect this machine first.");
      return native.command(action);
    },
  };
}
module.exports = { release, valid, linkedHost, prepareHost };
