import fs from "node:fs";
import path from "node:path";
import dgram from "node:dgram";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const first = 18300, last = 18319;
const maps = ["wake", "guadalcanal", "iwo", "coral"];
const status = "logs/server1/status.json";

// Ask the game port itself. It echoes our nonce, so only a live Reborn room passes.
export function rebornAnswers(port, timeout = 1000) {
  return new Promise(resolve => {
    const nonce = randomBytes(8);
    const expected = Buffer.concat([Buffer.from("BF43PONG"), nonce]);
    const socket = dgram.createSocket("udp4");
    const finish = ok => { clearTimeout(timer); socket.close(); resolve(ok); };
    const timer = setTimeout(() => finish(false), timeout);
    socket.once("error", () => finish(false));
    socket.once("message", reply => finish(reply.equals(expected)));
    socket.connect(port, "127.0.0.1", () => socket.send(Buffer.concat([Buffer.from("BF43PING"), nonce]), () => {}));
  });
}

// Reborn falls back to a backend on this machine when server.json names none,
// so an online room must carry the address shipped with the installed package.
function publicBackend(master) {
  const file = path.join(master, "server/server.default.json");
  let backend;
  try { backend = JSON.parse(fs.readFileSync(file, "utf8")).backend; } catch { /* Reported below. */ }
  if (typeof backend !== "string" || !/^[a-zA-Z0-9.-]{1,64}$/.test(backend) || /^(127\.|localhost$)/i.test(backend)) {
    throw Error("The Reborn package does not name its online backend");
  }
  return backend;
}

// reachable_local is only true on the backend's own machine, and the backend
// probes reachable once, before our firewall opens the port. Neither says
// whether this room is healthy.
export function rebornOccupancy(room) {
  try {
    const file = path.join(room.cwd, status);
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.size > 262144 || fs.realpathSync(file) !== file ||
        st.mtimeMs < room.processStartedAt - 1000 || Date.now() - st.mtimeMs > 20000) return null;
    const info = JSON.parse(fs.readFileSync(file, "utf8"));
    const server = JSON.parse(fs.readFileSync(path.join(room.cwd, "server.json"), "utf8")).servers[0];
    if (server.port !== room.port || info.state !== "registered" ||
        !Number.isInteger(info.players) || info.players < 0 ||
        info.players > server.max_players || !Number.isInteger(info.bots) || info.bots < 0) return null;
    return { players: info.players, maxPlayers: server.max_players, bots: info.bots };
  } catch { return null; }
}

export function rebornRecipe(root, home) {
  const master = path.join(root, "battlefield-1943-reborn");
  const game = path.join(master, "game");
  const directory = (port, ctx) => {
    if (!Number.isInteger(port) || port < first || port > last || !/^[a-zA-Z0-9_-]{1,128}$/.test(ctx.partyId || "")) {
      throw new Error("Invalid Reborn room or port");
    }
    return path.join(home, "bf1943-rooms", "pb-" + ctx.partyId);
  };
  return {
    portStart: first, portEnd: last, protocol: "udp",
    binaries: [path.join(master, "bf1943-server")],
    resolveBinary: ([file]) => {
      try {
        fs.accessSync(file, fs.constants.X_OK);
        fs.accessSync(path.join(master, "bin/bf1943"), fs.constants.X_OK);
        for (const asset of ["default.xex", "ArcadeInfo.xml"]) {
          const st = fs.statSync(path.join(game, asset));
          if (!st.isFile() || !st.size) return null;
        }
        return fs.statSync(path.join(game, "dist")).isDirectory() ? file : null;
      } catch { return null; }
    },
    cwd: directory,
    async prepareSpawn(port, ctx) {
      if (ctx.editionSlug && ctx.editionSlug !== "reborn") throw Error("Select the Reborn edition");
      const dir = directory(port, ctx);
      const size = ctx.settings?.maxPlayers ?? 16;
      // Upstream silently rounds 25–31 and 33–63 up, exceeding purchased slots.
      if (!Number.isInteger(size) || size < 2 || (size > 24 && size !== 32 && size !== 64)) {
        throw Error("Reborn supports 2–24, 32 or 64 players");
      }
      if (ctx.settings?.password) throw Error("Reborn does not enforce a server password");
      const map = ctx.settings?.map || "wake";
      if (!maps.includes(map)) throw Error("Unknown Reborn map");
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (fs.realpathSync(dir) !== dir) throw Error("Invalid Reborn directory");
      const link = path.join(dir, "game");
      if (!fs.existsSync(link)) fs.symlinkSync(game, link, "dir");
      if (fs.realpathSync(link) !== game) throw Error("Unexpected Reborn data location");
      const tmp = path.join(dir, "config-" + randomBytes(10).toString("hex"));
      const config = {
        version: 3, upnp: false, auto_update: false, web_remote: false,
        // A local user must never gain manager access through its no-password mode.
        web_password: { salt: randomBytes(16).toString("base64"), hash: randomBytes(32).toString("base64") },
        lan_only: !!ctx.testSpawn, ...(ctx.testSpawn ? {} : { backend: publicBackend(master) }), web_port: 19300 + port - first,
        servers: [{
          name: String(ctx.name || "PlayBound Reborn").replace(/[\r\n]/g, " ").slice(0, 48),
          maps: [map, ...maps.filter(m => m !== map)], max_players: size,
          listed: !ctx.testSpawn && !!ctx.managed, port, bots: 0, autostart: true,
        }],
      };
      fs.writeFileSync(tmp, JSON.stringify(config), { mode: 0o600, flag: "wx" });
      fs.renameSync(tmp, path.join(dir, "server.json"));
    },
    spawnEnv(port, ctx) {
      const dir = directory(port, ctx);
      return { HOME: dir, BF_SERVER_DATA: dir, BF_SERVER_NO_HANDOVER: "1",
        BF_SERVER_LOOPBACK_BASE: String(100 + port - first), BF_SERVER_BACKEND_BIND: "127.0.0." + (150 + port - first) };
    },
    args: () => ["run", "--no-browser"],
    startupReadyTimeoutMs: 90000,
    readinessRequirement: "register with Reborn and answer the local game query",
    async waitReady(room, child, timeout) {
      const until = Date.now() + timeout;
      while (Date.now() < until && child.exitCode == null && !child.signalCode) {
        if (rebornOccupancy(room) && await rebornAnswers(room.port)) return true;
        await delay(500);
      }
      return false;
    },
  };
}
