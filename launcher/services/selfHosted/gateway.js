"use strict";
const { fork } = require("node:child_process");
const path = require("node:path");

function pilotGateway(native = false) {
  const cwd = path.resolve(__dirname, "../../../platform");
  let seq = 0,
    child;
  const pending = new Map();
  function start() {
    const env = {
      PB_ISOLATED_HOST: "1",
      PB_NATIVE_PILOT: native ? "1" : "0",
      NODE_ENV: "test",
      MONGOMS_RUNTIME_DOWNLOAD: "false",
    };
    for (const name of [
      "PATH",
      "SystemRoot",
      "USERPROFILE",
      "TEMP",
      "TMP",
      "APPDATA",
      "LOCALAPPDATA",
      "HOMEDRIVE",
      "HOMEPATH",
      "ComSpec",
    ]) {
      if (process.env[name]) env[name] = process.env[name];
    }
    const proc = fork(path.join(cwd, "scripts/self-hosted-pilot.ts"), [], {
      execPath: process.versions.electron ? "node.exe" : process.execPath,
      execArgv: ["--import", "tsx"],
      cwd,
      env,
      windowsHide: true,
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
    proc.on("message", ({ seq, data, error }) => {
      const request = pending.get(seq);
      if (!request) return;
      clearTimeout(request.timer);
      pending.delete(seq);
      if (error) request.reject(Error(error));
      else request.resolve(data);
    });
    function closed() {
      if (proc !== child) return;
      child = null;
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(Error("Local gateway stopped. Retry connection."));
      }
      pending.clear();
    }
    proc.on("error", closed);
    proc.on("exit", closed);
    return proc;
  }
  function rpc(input) {
    child ??= start();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error("Local gateway timed out. Retry connection."));
      }, 30000);
      pending.set(id, { resolve, reject, timer });
      child.send({ seq: id, input });
    });
  }
  return {
    rpc,
    close() {
      if (child?.connected) child.disconnect();
    },
  };
}

function stagedMachine(machine, gateway) {
  let paired = false;
  const rpc = gateway.rpc;
  return {
    ...machine,
    async disconnect() {
      if (paired) await rpc({ op: "disconnect" });
      paired = false;
    },
    party: async (end) => rpc({ op: end ? "endParty" : "party" }),
    async command(action) {
      const identity = await machine.identity();
      if (!paired) {
        await rpc({ op: "pair", identity });
        paired = true;
      }
      try {
        const { key, lease, payload } = await rpc({
          op: "request",
          identity,
          action,
        });
        let data;
        try {
          data = await machine.command({ ...payload, job: key });
        } finally {
          const online = data?.rooms?.find(
            (r) =>
              r.port === (machine.native ? 27969 : 27960) &&
              r.state === "online",
          );
          await rpc({
            op: "ack",
            key,
            lease,
            ok: !!data && !data.error,
            host: online ? data.ip : undefined,
          });
        }
        return data;
      } catch (error) {
        paired = false;
        throw error;
      }
    },
  };
}
module.exports = { pilotGateway, stagedMachine };
