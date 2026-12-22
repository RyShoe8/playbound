"use strict";
// Adapt the local test machine to the same capability contract as hosted servers.
const target = "hosted:local-openarena";
const id = target.slice(7);
function snapshot(data) {
  if (data.error) throw Error(data.error);
  const port = data.native ? 27969 : 27960;
  const room = data.rooms.find((r) => r.port === port);
  const online = room?.state === "online";
  const server = {
    id,
    localTest: true,
    gameTitle: "OpenArena",
    gameSlug: "openarena",
    name: "OpenArena · This PC",
    visibility: "Local test",
    host: data.ip,
    port,
    slots: data.limit ?? 16,
    players: room?.players ?? null,
    online,
    description: data.native
      ? "Native Windows pilot. Only accessible on this PC."
      : "Self-hosted on Ubuntu. This address is for this PC only." +
        (room?.bots
          ? " " +
            room.bots +
            (room.bots === 1 ? " bot playing." : " bots playing.")
          : ""),
  };
  const control = {
    supported: true,
    gameSlug: server.gameSlug,
    gameTitle: server.gameTitle,
    role: "owner",
    canEdit: true,
    definitions: [],
    values: {},
    maps: online,
    capabilities: { liveApply: true },
    permissions: [
      "server:start",
      "server:stop",
      "server:restart",
      "server:change_map",
      "server:read_logs",
    ],
    status: {
      host: data.ip,
      port: server.port,
      status: online
        ? "running"
        : room?.state === "starting"
          ? "pending"
          : "stopped",
      error:
        room?.state === "failed"
          ? data.paused
            ? "Repeated crashes. Check Logs and choose Start to retry."
            : "OpenArena stopped unexpectedly. Check Logs."
          : null,
      resources: room?.resources,
    },
  };
  const maps = {
    running: online,
    current: room?.map || null,
    mode: "live",
    options: data.maps.map((value) => ({ value, label: value })),
  };
  const logs = {
    available: !!room,
    lines: (room?.log || "")
      .split("\n")
      .filter((line) => !/password|token|secret/i.test(line)),
    truncated: true,
  };
  return { server, control, maps, logs };
}
function createLocalHost(load = () => import("./windows.mjs")) {
  let disconnected = false;
  let progress = "",
    busy = false;
  async function call(input) {
    const op = input?.op;
    if (op === "progress") return { progress };
    if (
      ![
        "connect",
        "reconnect",
        "upgradeForge",
        "importGame",
        "copyValheimPassword",
        "copyJoinPassword",
        "copyAdminPassword",
        "repair",
        "uninstall",
        "party",
        "endParty",
        "disconnect",
        "overview",
        "start",
        "restart",
        "stop",
        "change",
        "maps",
        "logs",
        "overlay",
      ].includes(op)
    )
      throw Error("Unsupported server operation");
    if (op === "change" && !/^oa_dm[1-7]$/.test(String(input.map)))
      throw Error("Choose an installed map.");
    if (busy) throw Error(progress || "Server is busy.");
    busy = true;
    try {
      const machine = await load();
      if (
        machine.remote &&
        ["repair", "uninstall", "party", "endParty"].includes(op)
      )
        throw Error("Unavailable on this test machine.");
      if (op === "disconnect") {
        await machine.disconnect();
        disconnected = !machine.remote;
        return { connected: false };
      }
      if (op === "reconnect") disconnected = false;
      if (disconnected && !["connect", "uninstall"].includes(op))
        return { connected: false, disconnected: true };
      if (machine.forge && op === "overview" && machine.pilot) {
        const state = await machine.status();
        const pilot = machine.pilot(state);
        if (pilot) return { connected: false, pilot };
        if (state?.forge && !state.paired) return { connected: false, relink: true };
      }
      if (op === "upgradeForge") {
        if (!machine.forge || !machine.pilot) throw Error("Windows Forge required.");
        await machine.install(text => { progress = text; }, true);
        return { connected: true };
      }
      const ready = ["uninstall", "repair"].includes(op)
        ? false
        : await machine.installed();
      if (op === "copyValheimPassword" || op === "copyJoinPassword" || op === "copyAdminPassword") {
        if (!ready || !machine.forge || !machine.copyValheimPassword || machine.remote)
          throw Error("Connect this Windows PC to Forge first.");
        const game = op === "copyValheimPassword" ? "valheim" : input.game;
        if (!["deus-ex-goty-edition:hx-coop","valheim","ark-survival-evolved","project-zomboid","enshrouded","palworld","satisfactory","unreal-tournament","7-days-to-die"].includes(game))
          throw Error("Select a game with a join password.");
        const admin = op === "copyAdminPassword";
        if (admin && !["project-zomboid","satisfactory"].includes(game))
          throw Error("Select a server with administrator access.");
        return machine.copyValheimPassword(game,admin);
      }
      if (op === "importGame") {
        if (!ready || !machine.forge || !machine.importGame)
          throw Error("Connect this Windows PC to Forge first.");
        return machine.importGame(input.game, text => { progress = text; });
      }
      if (op === "uninstall") {
        if (machine.forge) {
          const state = await machine.status();
          if (state?.rooms?.some((r) => r.state !== "stopped"))
            throw Error("Stop the game first.");
          await machine.disconnect();
        }
        await machine.uninstall();
        if (!machine.forge) await machine.disconnect();
        return { connected: false };
      }
      if (
        op === "repair" ||
        (!ready && ["connect", "reconnect"].includes(op))
      ) {
        const prepare =
          op === "repair" && machine.repair ? machine.repair : machine.install;
        await prepare((text) => {
          progress = text;
        });
      }
      if (op === "connect") disconnected = false;
      if (!ready && !["connect", "reconnect", "repair"].includes(op))
        return { connected: false };
      let action = "status";
      if (op === "change") action = "map";
      if (op === "connect" || op === "start") action = "start";
      if (op === "restart" || op === "stop") action = op;
      progress = "Checking OpenArena";
      const request = { action };
      if (action === "map") request.map = input.map;
      if (action === "restart")
        request.map =
          snapshot(await machine.command({ action: "status" })).maps.current ||
          "oa_dm1";
      const info = snapshot(await machine.command(request));
      if (machine.native) info.server.name = "OpenArena on Windows";
      if (machine.forge) {
        info.server.description =
          "Forge on this PC · UDP 27969. Local status does not confirm internet access.";
        info.server.visibility = "Unlisted";
        info.maps.mode = "restart";
        info.control.capabilities.liveApply = false;
      }
      if (machine.remote) {
        info.server.name = "OpenArena · Test VPS";
        info.server.description =
          "Private VPS test. Closing PlayBound keeps this game running.";
        if (machine.cloud) {
          info.server.name = machine.preview
            ? "OpenArena / Lightsail simulation"
            : "OpenArena / Amazon Lightsail";
          info.server.description = machine.preview
            ? "Simulated game controls. No AWS account, charges or network connection."
            : "Access restricted to the tester IP selected during deployment. Map changes on Windows restart the room.";
          if (machine.preview) {
            info.server.localTest = false;
            info.server.host = "";
          }
        }
        info.server.visibility = "Unlisted";
        info.control.permissions = info.control.permissions.filter(
          (p) => p !== "server:read_logs",
        );
      }
      if (op === "party" || op === "endParty") {
        if (!info.server.online && op === "party")
          throw Error("Start OpenArena first.");
        return machine.party(op === "endParty");
      }
      if (op === "stop") await machine.party?.(true);
      if (op === "maps" || op === "change") return info.maps;
      if (op === "logs") return info.logs;
      if (op === "overlay")
        return {
          ...info.control,
          permissions: info.control.permissions.filter(
            (p) => p !== "server:read_logs",
          ),
        };
      return { connected: true, server: info.server, control: info.control };
    } finally {
      progress = "";
      busy = false;
    }
  }
  return { call };
}
function registerLocalHost({ app, ipcMain, launcherJson, getApiBase }) {
  const forge = require("./forge");
  const production =
    app.isPackaged &&
    process.platform === "win32" &&
    process.arch === "x64" &&
    forge.valid(forge.release);
  const enabled =
    production ||
    (!app.isPackaged &&
      process.platform === "win32" &&
      process.argv.includes("--playbound-local-host"));
  const { pilotGateway, stagedMachine } = require("./gateway");
  const native =
    production || (enabled && process.argv.includes("--native-windows"));
  const gateway = pilotGateway(native);
  if (enabled) app.once("before-quit", () => gateway.close());
  const alias =
    enabled &&
    !production &&
    process.argv.includes("--private-vps") &&
    process.env.PLAYBOUND_PILOT_SSH_ALIAS;
  const cloud =
    enabled && !native && !alias && process.argv.includes("--lightsail-pilot")
      ? require("./cloudMachine").cloudMachine({
          app,
          launcherJson,
          getApiBase,
        })
      : null;
  let machine = production
    ? forge.linkedHost(require("./native"), async (body) => {
        if (new URL(getApiBase()).origin !== "https://playbound.club")
          throw Error("Unexpected account endpoint.");
        const response = await launcherJson("/api/hosting/self-hosted", {
          method: "POST",
          body,
        });
        if (!response || response.error)
          throw Error(response?.error || "Sign in to your machine license.");
        return response;
      })
    : cloud;
  const host = createLocalHost(
    async () =>
      (machine ??= alias
        ? require("./remoteMachine").remoteMachine(
            { app, launcherJson, getApiBase },
            alias,
            process.env.PLAYBOUND_PILOT_GAME_IP,
          )
        : stagedMachine(
            native ? require("./native") : await import("./windows.mjs"),
            gateway,
          )),
  );
  async function request(input) {
    if (input?.op === "enabled") {
      if (production)
        try {
          const access = await launcherJson("/api/hosting/self-hosted", {
            method: "POST",
            body: { op: "list" },
          });
          return (
            !!(
              access?.forgeEnrollment && access.machines?.length < access.limit
            ) ||
            !!(await machine.status())?.forge ||
            !!(await machine.registered?.())
          );
        } catch {
          return !!(await machine.status().catch(() => null))?.forge;
        }
      return enabled;
    }
    if (input?.op === "destination")
      return cloud
        ? { cloud: true }
        : alias
          ? { alias }
          : { native, forge: production, setup: native ? require("./native").setupDetails() : null };
    if (!enabled) return { error: "Local hosting test is disabled." };
    try {
      if (production && input?.op === "checkSetup") {
        await require("./native").checkSetup();
        return { ready: true };
      }
      if (cloud && input?.op?.startsWith("cloud"))
        return await cloud.dispatch(input);
      return await host.call(input);
    } catch (e) {
      return { error: e.message };
    }
  }
  ipcMain.handle("local-host-request", (_event, input) => request(input));
  return { enabled, request, target };
}
module.exports = { createLocalHost, registerLocalHost };
