// Private, machine-local entry point for already provisioned customer runtimes.
// The connector can only name a catalog key and an operation. It cannot supply
// a path, process ID, server token, resource policy, port or engine arguments.
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { supportsCustomerIdentity } from "./customerIdentityProfiles.js";

export const forgeGames = createRequire(import.meta.url)("./forgeGames.json");
export const forgeSocket = "/run/playbound-forge/control";
export const configFile = "/etc/playbound/forge-rooms.json";
export function readConfig(file = configFile) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.uid !== 0 || (stat.mode & 0o027) || stat.size > 262144 ||
      fs.realpathSync(file) !== file) throw Error("Invalid Forge host configuration permissions");
  for (let dir = path.dirname(file); dir !== "/"; dir = path.dirname(dir)) {
    const parent = fs.lstatSync(dir);
    if (!parent.isDirectory() || parent.uid !== 0 || parent.mode & 0o022)
      throw Error("Untrusted Forge configuration directory");
  }
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!config || typeof config !== "object" || Array.isArray(config)) throw Error("Invalid configuration");
  return config;
}

export function roomPlan(key, config) {
  if (!Object.hasOwn(forgeGames, key) || !Object.hasOwn(config, key))
    throw Error("Unknown private room");
  const { recipe: gameSlug, title, max = 16 } = forgeGames[key];
  const { players: allocation, resourceLimits, sealedToken } = config[key];
  if (!Number.isInteger(allocation) || allocation < 2 || allocation > 16) throw Error("Invalid player allocation");
  const players = Math.min(allocation, max);
  const settings = gameSlug === "re-volt-rvgl" ? {} : { maxPlayers: players };
  if (gameSlug === "renegade-x") settings.map = "CNC-Canyon";
  return {
    communityServerId: createHash("sha256").update("forge-room-v1/" + key).digest("hex").slice(0, 24),
    gameSlug, partyId: null, customerOwned: true, name: "PlayBound " + title,
    editionSlug: key.split(":")[1] ?? "", settings, resourceLimits, sealedToken,
    ...(supportsCustomerIdentity(gameSlug) ? { identityProfile: gameSlug + "-unix-v1" } : {}),
  };
}

export function fixedRecipe(recipe, gameSlug, editionSlug = "") {
  const entry = Object.entries(forgeGames).find(([key, game]) =>
    game.recipe === gameSlug && (key.split(":")[1] ?? "") === editionSlug);
  const spec = entry?.[1];
  const span = recipe.portSpan || (recipe.portStride > 1 ? 2 : 1);
  if (!spec || spec.span !== span || recipe.protocol !== spec.protocol ||
      spec.port < recipe.portStart || spec.port + span - 1 > recipe.portEnd ||
      (spec.port - recipe.portStart) % (recipe.portStride || 1)) throw Error("Invalid Forge port assignment");
  return { ...recipe, portStart: spec.port, portEnd: spec.port + span - 1 };
}

export function control({ config, available, find, start, stop, healthy, metrics, occupancy, qualification = false }) {
  const pending = new Map(), failed = new Set();
  const stopping = new Set(), stopped = new Set();
  const plans = new Map(Object.keys(config).map(key => [key, roomPlan(key, config)]));
  function enabled(key) {
    const plan = plans.get(key);
    return !!plan && (find(plan.communityServerId) || pending.has(key) ||
      ((qualification || config[key].approved === true) && available(plan)));
  }
  async function transition(key, action, plan, current) {
    if (current && action !== "start") await stop(current);
    if (action === "stop") return;
    if (!available(plan)) throw Error("Package changed before launch");
    const result = await start(plan);
    const room = result?.room;
    if (!room || room.port !== forgeGames[key].port || room.communityServerId !== plan.communityServerId ||
        room.gameSlug !== plan.gameSlug || !healthy(room)) throw Error("Room did not confirm readiness");
  }
  async function request(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Invalid operation");
    const { game: key, action } = input;
    if (action === "games" && Object.keys(input).length === 1)
      return { games: [...plans.keys()].filter(enabled) };
    if (Object.keys(input).length !== 2 || !["status","start","restart","stop"].includes(action) ||
        !(enabled(key) || (action === "status" && stopped.has(key)))) throw Error("Unavailable operation");
    const plan = plans.get(key), port = forgeGames[key].port;
    const current = find(plan.communityServerId);
    if (current && (current.gameSlug !== plan.gameSlug || current.port !== port || !current.customerOwned))
      throw Error("Room ownership mismatch");
    if (pending.has(key)) {
      if (action !== "status") throw Error("Operation in progress");
      return { port, online: false, phase: stopping.has(key) ? "stopping" : "starting" };
    }
    // A running room may still be stopped after an on-disk update. Never
    // restart it on the replacement engine with the previous qualification.
    if ((action === "restart" || action === "start") && !available(plan))
      throw Error("Package needs qualification");
    if (action !== "status" && !(action === "start" && current)) {
      failed.delete(key);
      stopped.delete(key);
      if (action === "stop") stopping.add(key);
      const task = transition(key, action, plan, current)
        .catch(() => { failed.add(key); console.error("Forge room operation failed:", key, action); })
        .finally(() => {
          if (stopping.delete(key) && !failed.has(key)) stopped.add(key);
          pending.delete(key);
        });
      pending.set(key, task);
      return { port, online: false, phase: stopping.has(key) ? "stopping" : "starting" };
    }
    const blocked = {port, online:false, phase:"blocked"};
    if (current && !available(plan)) return blocked;
    const online = !!current && healthy(current);
    const result = { port, online };
    if (online) {
      if (occupancy) {
        // A slow or unsupported query must not tie up the connector or turn
        // an unknown population into a claim that a server is empty.
        let timer;
        const population = await Promise.race([
          Promise.resolve().then(() => occupancy(current)).catch(() => null),
          new Promise(resolve => { timer = setTimeout(() => resolve(null), 1400); }),
        ]).finally(() => clearTimeout(timer));
        if (find(plan.communityServerId) !== current || pending.has(key) || !healthy(current))
          return { port, online:false, phase:pending.has(key) ? "starting" : "failed" };
        if (!available(plan)) return blocked;
        for (const field of ["players", "bots"]) {
          const n = population?.[field];
          if (Number.isInteger(n) && n >= 0 && n <= 16) result[field] = n;
        }
      }
      const sample = metrics(current);
      if (sample?.available && Number.isFinite(sample.cpuCores) && Number.isSafeInteger(sample.rssBytes)) {
        result.cpuCores = sample.cpuCores;
        result.rssMB = Math.floor(sample.rssBytes / 1048576);
      }
    }
    if (!online && (failed.has(key) || current)) return { port, online: false, phase: "failed" };
    return result;
  }
  // One pending operation per recipe. Qualification runs locally while the
  // customer socket is closed, so failed packages never enter the picker.
  async function qualify(key) {
    if (!qualification || !enabled(key) || find(plans.get(key).communityServerId))
      throw Error("Qualification requires an idle installed room");
    try {
      for (const action of ["start", "restart"]) {
        await request({game:key, action});
        await pending.get(key);
        if (failed.has(key) || !(await request({game:key,action:"status"})).online) throw Error("Startup check failed");
      }
    } finally {
      if (find(plans.get(key).communityServerId)) {
        await request({game:key,action:"stop"});
        await pending.get(key);
      }
    }
    if (failed.has(key) || find(plans.get(key).communityServerId)) throw Error("Stop check failed");
  }
  return { request, qualify };
}

export function serve(request, socket = forgeSocket) {
  const server = net.createServer(client => {
    let data = "", sent = false;
    client.on("error", () => client.destroy());
    client.setTimeout(5000, () => client.destroy());
    client.on("data", chunk => {
      if (sent || (data += chunk).length > 512) return client.destroy();
      if (!data.includes("\n")) return;
      sent = true;
      Promise.resolve().then(() => request(JSON.parse(data)))
        .then(result => client.end(JSON.stringify(result)))
        .catch(() => client.end('{"error":true}'));
    });
  });
  if (socket === forgeSocket) {
    if (process.env.LISTEN_PID !== String(process.pid) || process.env.LISTEN_FDS !== "1")
      throw Error("Use playbound-forge.socket for local control");
    server.listen({fd:3});
  } else server.listen(socket, () => fs.chmodSync(socket, 0o600));
  return server;
}
