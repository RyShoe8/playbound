"use strict";
const { cloudMachine } = require("./cloudMachine");
const { orbitAccount } = require("./orbitAccount");
const forge = require("./forge");

function signedWindows() {
  return forge.valid(forge.release) && require("./forgeCatalog").matchesCatalog(forge.release);
}

function createOrbit({ send, connect = orbitAccount, create = cloudMachine }) {
  let session,
    active,
    busy = false;
  async function post(path, body) {
    const response = await send(path, { method: "POST", body });
    if (!response || response.error)
      throw Error(response?.error || "Sign in and reopen Orbit.");
    return response;
  }
  const journal = (body) => post("/api/hosting/orbit", body);
  async function dispatch(input) {
    if (busy) throw Error("An Orbit action is already in progress.");
    if (input.op === "signOut") {
      session?.account.clear();
      session = null;
      active = null;
      return { ok: true };
    }
    busy = true;
    try {
      const inventory = await journal({ op: "inventory" });
      if (!Array.isArray(inventory.entries) || !inventory.scope)
        throw Error("Orbit is unavailable.");
      const { scope, available, entries } = inventory;
      if (session?.scope !== scope) {
        session?.account.clear();
        session = { scope, account: connect() };
        active = null;
      }
      const { account } = session;
      if (input.op === "inventory")
        return {
          available,
          entries: entries.map(({ entry: d }) => ({
            id: d.id,
            name: d.name,
            region: d.region,
            stage: d.stage,
            imported: d.imported,
            usd: d.plan.usd,
          })),
        };

      if (input.op === "select") {
        const saved = entries.find((x) => x.entry.id === input.id);
        if (!saved && (input.id || !available))
          throw Error("Check your machine allowance and Orbit access.");
        let data = saved?.entry || null,
          revision = saved?.revision || null;
        const check = async () => {
          const current = await journal({ op: "inventory" });
          if (
            current.scope !== scope ||
            (data &&
              current.entries.find((x) => x.entry.id === data.id)?.revision !==
                revision)
          )
            throw Error("Account or deployment changed. Reopen Orbit.");
        };
        const record = {
          read: async () => (data ? structuredClone(data) : null),
          async write(entry) {
            if (entry && JSON.stringify(entry) === JSON.stringify(data)) return;
            if (entry) {
              const r = await journal({ op: "save", scope, revision, entry });
              revision = r.revision;
            } else {
              await journal({ op: "complete", scope, id: data.id, revision });
              revision = null;
            }
            data = structuredClone(entry);
          },
          async release(id) {
            await check();
            await post("/api/hosting/self-hosted", {
              op: "releaseCloud",
              id,
              scope,
            });
          },
        };
        const machine = create({
          getApiBase: () => "https://playbound.club",
          launcherJson: send,
          orbit: { aws: account.aws, release: forge.release, record, check },
        });
        active = { machine, record, check, revision: () => revision };
        return { ok: true };
      }
      if (!active) throw Error("Reopen Orbit and select a deployment.");
      const d = await active.record.read();
      if (
        d &&
        entries.find((x) => x.entry.id === d.id)?.revision !== active.revision()
      )
        throw Error("Deployment changed. Reopen Orbit.");
      if (input.op === "cloudLogin") {
        const id = await account.login(input, d?.account);
        if (!id) throw Error("AWS sign-in cancelled.");
        await active.check();
        return { account: id };
      }
      if (input.op === "cloudInfo") {
        return {
          ...(await active.machine.dispatch(input)),
          guided: true,
          signedWindows: signedWindows(),
          account: account.status(),
        };
      }
      if (
        ![
          "cloudQuote",
          "cloudCreate",
          "cloudImport",
          "cloudDiscover",
          "cloudRefresh",
          "cloudCheck",
          "cloudGuests",
          "cloudAccess",
          "cloudDetach",
          "cloudDelete",
        ].includes(input.op)
      )
        throw Error("Unsupported request.");
      if (
        ["cloudQuote", "cloudCreate", "cloudImport", "cloudDiscover"].includes(
          input.op,
        ) &&
        !available
      )
        throw Error("Enrollment closed or all slots are in use.");
      if (input.os === "windows" && !signedWindows())
        throw Error("Windows is awaiting a signed service release.");
      return await active.machine.dispatch(input);
    } finally {
      busy = false;
    }
  }
  return { dispatch };
}
module.exports = { createOrbit };
