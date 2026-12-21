"use strict";
const { randomUUID } = require("node:crypto");
const { remotePilot } = require("./remote");
const { catalog: games } = require("./gamePorts");
const titles = Object.fromEntries(
  Object.entries(games).map(([key, g]) => [key, g.title]),
);

// Selection lasts for the launcher session. Changing it invalidates any
// outstanding overlay buttons. The gateway checks ownership on every job.
function createMachineOverlay(api) {
  let selected, pending;
  async function select({ id, game, room }) {
    const m = (await api.list()).machines.find((x) => x.id === id);
    if (
      !m?.pairedAt ||
      !Object.hasOwn(titles, game) ||
      !(m.capabilities?.games ?? ["openarena"]).includes(game) ||
      !Number.isInteger(room) ||
      room < 1 ||
      room > Math.min(games[game].rooms ?? 10, m.capabilities?.rooms ?? 1)
    )
      throw Error("Select a connected server.");
    const target = "hosted:machine-" + randomUUID();
    selected = {
      target,
      id,
      game,
      room,
      roster: game === "openarena" && !!m.capabilities?.rosterV1,
      settings: !!m.capabilities?.settingsV1 && !games[game].lobby,
      restartMaps:
        m.cloud === "windows" ||
        m.capabilities?.system === "windows" ||
        m.capabilities?.basePort === 27969 ||
        game === "teeworlds" ||
        game === "teeworlds:ddnet",
      legacy: !m.capabilities,
      name: titles[game] + " · " + m.name + " · " + room,
    };
    pending = null;
    return { ok: true };
  }
  function context(running, launches) {
    if (!selected) return null;
    const [slug, edition] = selected.game.split(":");
    if (!running.includes(slug)) return null;
    const active = launches?.get(slug)?.editionSlug;
    if (
      edition
        ? active !== edition
        : active && Object.hasOwn(games, slug + ":" + active)
    )
      return null;
    return {
      id: selected.target,
      gameSlug: selected.game.split(":")[0],
      gameTitle: selected.name,
      hosted: true,
    };
  }
  async function request(target, op, map) {
    const m = selected;
    if (!m || target !== m.target)
      return { error: "Choose your server again in My Servers." };
    const levels = games[m.game].maps;
    const kick =
      op === "kick" &&
      m.roster &&
      typeof map === "string" &&
      /^[a-f0-9]{32}$/.test(map);
    const tool = ["configure", "backup", "restore"].includes(op);
    if (
      tool &&
      (!m.settings ||
        (op === "configure" &&
          (!Number.isInteger(map) ||
            map < (games[m.game].min ?? 1) ||
            map > (games[m.game].max ?? 16))))
    )
      return { error: "Unsupported settings." };
    if (
      (!tool &&
        !kick &&
        !["overlay", "maps", "start", "stop", "restart", "change"].includes(
          op,
        )) ||
      (op === "change" && !levels.includes(map))
    )
      return { error: "Unsupported action." };
    const action = ["overlay", "maps"].includes(op)
      ? "status"
      : op === "change"
        ? "map"
        : op;
    const payload = {
      action,
      ...(m.legacy ? {} : { game: m.game, room: m.room }),
      ...(kick ? { player: map } : {}),
      ...(action === "configure" ? { limit: map } : {}),
      ...(action === "map" ? { map } : {}),
    };
    try {
      if (pending && (pending.action !== "status" || action !== "status"))
        return { error: "A server request is pending." };
      if (!pending)
        pending = {
          action,
          result: api.run(m.id, payload).finally(() => {
            if (selected === m) pending = null;
          }),
        };
      const result = await pending.result;
      if (m !== selected || !result) throw Error();
      if (op === "maps" || op === "change")
        return {
          running: result.online,
          current: result.map,
          mode: m.restartMaps ? "restart" : "live",
          options: levels.map((value) => ({ value, label: value })),
        };
      if (op === "configure") return { outcome: "planned" };
      if (op !== "overlay") return { ok: true };
      return {
        supported: true,
        gameSlug: m.game.split(":")[0],
        gameTitle: m.name,
        role: "owner",
        canEdit: true,
        definitions:
          m.settings && !result.online
            ? [
                {
                  key: "limit",
                  apply: "restart",
                  type: "number",
                  label: "Player limit",
                  help:
                    (games[m.game].min ?? 1) +
                    " to " +
                    (games[m.game].max ?? 16) +
                    " players on next start",
                  min: games[m.game].min ?? 1,
                  max: games[m.game].max ?? 16,
                },
              ]
            : [],
        values: m.settings ? { limit: result.limit } : {},
        roomInfo: m.settings
          ? {
              world: !!games[m.game].world,
              limit: result.limit,
              players: result.players,
              roster: m.roster ? result.roster : [],
              rssMB: result.rssMB,
            }
          : null,
        maps: !!result.online && !!levels.length,
        capabilities: { liveApply: !m.restartMaps },
        permissions: result.phase === "blocked" ? ["server:stop"] :
          ["starting", "stopping"].includes(result.phase) ? [] : [
          ...(m.settings
            ? [
                ...(!games[m.game].world ||
                (!result.online && result.worldReady)
                  ? ["server:backup"]
                  : []),
                ...(!result.online && result.backup ? ["server:restore"] : []),
              ]
            : []),
          ...(m.roster ? ["server:kick"] : []),
          "server:start",
          "server:stop",
          "server:restart",
          ...(levels.length ? ["server:change_map"] : []),
        ],
        status: {
          port: result.port ?? 27960,
          status: result.phase ?? (result.online ? "running" : "stopped"),
          error: null,
        },
      };
    } catch {
      return {
        error: "Check your connection and server access in My Servers.",
      };
    }
  }
  return { select, context, request };
}

function registerMachineOverlay({ ipcMain, launcherJson, getApiBase, allow }) {
  const send = async (...args) => {
    if (new URL(getApiBase()).origin !== "https://playbound.club")
      throw Error("Unexpected PlayBound origin.");
    return launcherJson(...args);
  };
  let orbit;
  ipcMain.handle(
    "orbit-guest-request",
    async (event, party, accessId, share) => {
      if (
        !allow(event) ||
        process.env.PLAYBOUND_SMOKE_ROOT ||
        typeof share !== "boolean"
      )
        return { error: "Unavailable" };
      try {
        if (share) {
          const { response } = await require("electron").dialog.showMessageBox({
            type: "question",
            buttons: ["Cancel", "Share and request access"],
            defaultId: 0,
            cancelId: 0,
            message:
              "Share your public IPv4 address with this party’s server owner?",
            detail:
              "The owner can review it for 10 minutes. If approved, anyone on your address can reach this game’s public ports until the owner removes access.",
          });
          if (response !== 1) return { cancelled: true };
        }
        return await send("/api/hosting/self-hosted", {
          method: "POST",
          body: { op: "guestRequest", party, accessId, share },
        });
      } catch {
        return { error: "Could not contact Orbit." };
      }
    },
  );
  ipcMain.handle("hosting-orbit", async (event, input) => {
    if (!allow(event) || process.env.PLAYBOUND_SMOKE_ROOT)
      return { error: "Open Orbit in the launcher." };
    try {
      orbit ??= require("./orbit").createOrbit({ send });
      return await orbit.dispatch(input);
    } catch (error) {
      return { error: error.message };
    }
  });
  const api = remotePilot(send, "unused");
  const install = require("./trustedHost").trustedInstaller(send);
  ipcMain.handle("connect-trusted-host", (event, id, remove) =>
    allow(event)
      ? install(id, remove)
      : { error: "Open My Servers in the launcher." },
  );
  const overlay = createMachineOverlay(api);
  ipcMain.handle("disconnect-host-machine", async (_event, id) => {
    if (!allow(_event)) return false;
    const machine = (await api.list()).machines.find((m) => m.id === id);
    if (!machine?.pairedAt) throw Error("Machine unavailable.");
    const { response } = await require("electron").dialog.showMessageBox({
      type: "warning",
      buttons: ["Cancel", "Disconnect"],
      defaultId: 0,
      cancelId: 0,
      message: "Disconnect " + machine.name + "?",
      detail:
        "This revokes PlayBound control. Servers may keep running and provider charges continue. No files are deleted.",
    });
    if (response !== 1) return false;
    await api.disconnect(id);
    return true;
  });
  ipcMain.handle("select-machine-overlay", async (_event, input) => {
    try {
      return await overlay.select(input);
    } catch {
      return { error: "Select a connected machine in My Servers." };
    }
  });
  return overlay;
}
module.exports = { createMachineOverlay, registerMachineOverlay };
