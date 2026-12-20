"use strict";
const { remotePilot } = require("./remote");
const { isIPv4 } = require("node:net");
const fs = require("node:fs/promises");
const path = require("node:path");

// Exactly one pre-authorized machine during private testing. Bind the join IP to
// the machine returned by enrollment, never the first server on the account.
function remoteMachine({ app, launcherJson, getApiBase }, alias, address) {
  if (!isIPv4(address)) throw Error("No test server address configured.");
  const api = remotePilot(async (...args) => {
    if (new URL(getApiBase()).origin !== "https://playbound.club")
      throw Error("Unexpected PlayBound API origin.");
    return launcherJson(...args);
  }, alias);
  const file = path.join(app.getPath("userData"), "pilot-machine.json");
  let id;
  async function installed() {
    const saved = await fs
      .readFile(file, "utf8")
      .then(JSON.parse)
      .catch(() => null);
    if (!saved || saved.alias !== alias || saved.address !== address)
      return false;
    const { machines } = await api.list();
    if (!machines.some((machine) => machine.id === saved.id))
      throw Error("This account has no access to the connected machine.");
    id = saved.id;
    return true;
  }
  return {
    remote: true,
    installed,
    async install(progress) {
      progress("Installing OpenArena and connecting the Ubuntu server…");
      const result = await api.connect();
      id = result.id;
      await fs.writeFile(file, JSON.stringify({ id, alias, address }));
    },
    async disconnect() {
      if (!(await installed())) return;
      await api.disconnect(id);
      await fs.unlink(file);
      id = null;
    },
    async command(action) {
      if (!id) throw Error("Connect your test server first.");
      const data = await api.run(id, action);
      return {
        ip: address,
        maps: Array.from({ length: 7 }, (_, i) => "oa_dm" + (i + 1)),
        rooms: data.online
          ? [{ ...data, state: "online", port: 27960, log: "" }]
          : [],
      };
    },
  };
}
module.exports = { remoteMachine };
