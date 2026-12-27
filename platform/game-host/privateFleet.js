import http from "node:http";
import net from "node:net";
import path from "node:path";
import fs from "node:fs";
import { privateRoomScope } from "./privateRoomScope.js";

// Operator-owned endpoints only. A game process must never receive fleet credentials.
// Managed games get up to 45 seconds to save their world and exit. Keep
// inventory reads short so an offline worker cannot hold up reconciliation.
export function workerTimeoutMs(method, path) {
  if (method === "DELETE") return 55_000;
  return path.endsWith("/world-backups") ? 115_000 : 6_000;
}

function request(room, method, path, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      socketPath: room.socket, method, path, agent: false,
      signal: AbortSignal.timeout(workerTimeoutMs(method, path)),
      headers: { authorization: "Bearer " + room.secret, "content-type": "application/json" },
    }, res => {
      const chunks = [];
      let length = 0;
      res.on("error", reject);
      res.on("data", chunk => {
        length += chunk.length;
        if (length > 1024 * 1024) res.destroy(new Error("Private response too large"));
        else chunks.push(chunk);
      });
      res.on("end", () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(Buffer.concat(chunks).toString()) }); }
        catch { reject(new Error("Invalid private response")); }
      });
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

export function loadPrivateFleet(env) {
  if (!env.PLAYBOUND_PRIVATE_FLEET_FILE) return null;
  const filename = env.PLAYBOUND_PRIVATE_FLEET_FILE;
  const meta = fs.lstatSync(filename);
  if (env.PLAYBOUND_PRIVATE_ROOM_ID || !meta.isFile() || meta.uid !== 0 || (meta.mode & 0o027)) {
    throw new Error("Require a root-owned, private, read-only fleet configuration");
  }
  const state = path.join(env.GAME_HOST_STATE_DIR || "/var/lib/playbound-host/state", "enrollment");
  return privateFleet(JSON.parse(fs.readFileSync(filename, "utf8")), env.GAME_HOST_SECRET, request, state);
}

// Reserve the entire recipe span per public IP. This does not expose admin
// ports. Ingress must still forward only the game's public listeners.
const reservedSpan = new Map([
  ["7-days-to-die",4], ["valheim",3], ["ark-survival-evolved",3], ["palworld",3],
  ["rust",3], ["project-zomboid",2], ["satisfactory",2],
]);

// An operator provisions one empty marker for a fresh worker. Consume it once,
// even if the caller disconnects. Deleting a customer record can never put a
// used world back in the pool. Lost replies require operator reconciliation.
export function privateFleet(rows, fleetSecret, send = request, state = null) {
  const marker = (r, ext) => path.join(state, r.id + "." + ext);
  const enrolled = r => !r.pool || fs.existsSync(marker(r,"claimed"));
  if (!Array.isArray(rows) || !rows.length || rows.length > 64) throw new Error("Invalid private fleet size");
  const assignments = new Map();
  const secrets = new Set([fleetSecret]);
  const endpoints = new Set();
  for (const row of rows) {
    const { id, game, secret, host, port, internalPort } = row;
    const scope = privateRoomScope({ PLAYBOUND_PRIVATE_ROOM_ID: id, PLAYBOUND_PRIVATE_ROOM_GAME: game,
      GAME_HOST_BIND_ADDRESS:"127.0.0.1", GAME_HOST_PUBLIC_IP:"127.0.0.1" });
    if (row.pool != null && (row.pool !== true || !state || typeof row.region !== "string" ||
        !/^[a-z0-9-]{1,48}$/.test(row.region) || !Number.isInteger(row.maxSlots) ||
        row.maxSlots < 2 || row.maxSlots > 64)) throw new Error("Invalid private pool");
    const span = reservedSpan.get(game) ?? 1;
    if (!scope || game === "counter-strike-2" || assignments.has(id) || secrets.has(secret) ||
        typeof secret !== "string" || !/^[a-f0-9]{64}$/.test(secret) || !net.isIPv4(host) ||
        ![port,internalPort].every(p => Number.isInteger(p) && p >= 1024 && p + span - 1 <= 65535) ||
        (row.pool && game === "valheim" && row.maxSlots !== 10)) throw new Error("Invalid or duplicate private assignment");
    assignments.set(id, { ...row, scope, socket: "/run/playbound-private/" + id + "/agent.sock" });
    secrets.add(secret);
    for (let offset = 0; offset < span; offset++) {
      const endpoint = host + ":" + (port + offset);
      if (endpoints.has(endpoint)) throw new Error("Overlapping private room ports");
      endpoints.add(endpoint);
    }
  }
  function project(row, room) {
    if (room.communityServerId !== row.id || room.gameSlug !== row.game || room.port !== row.internalPort ||
        !/^room_[a-f0-9]{16}$/.test(room.roomId)) throw new Error("Unexpected private runtime");
    return { ...room, host:row.host, port:row.port, pid: null };
  }
  async function available(gameSlug, regionKey, slots) {
      const choices = [...assignments.values()].filter(r => r.pool && (!gameSlug || r.game === gameSlug) &&
        (!regionKey || r.region === regionKey) && r.maxSlots >= slots && !enrolled(r) && fs.existsSync(marker(r,"available")));
      const ready = await Promise.all(choices.map(async r => {
        try {
          const {status,data} = await send(r,"GET","/managed");
          return status === 200 && data.assignment?.id === r.id && data.assignment.game === r.game &&
            data.assignment.ready === true && Array.isArray(data.rooms) && !data.rooms.length &&
            Object.keys(data.jobs).length === 0;
        } catch { return false; }
      }));
      return choices.filter((r,i) => ready[i] && !enrolled(r)).sort((a,b) => a.maxSlots-b.maxSlots);
  }
  return {
    async capacity() {
      return (await available(null,null,2)).map(({game,region,maxSlots}) => ({game,region,maxSlots}));
    },
    has: id => assignments.has(id),
    slotLimit: id => assignments.get(id)?.maxSlots,
    async claim({gameSlug, regionKey, slots}) {
      if (!gameSlug || !regionKey || !Number.isInteger(slots) || slots < 2) return null;
      const choices = await available(gameSlug, regionKey, slots);
      for (const r of choices) {
        try {
          // Exclusive creation is atomic across processes. A duplicate marker or
          // missing directory never grants a new lease.
          fs.closeSync(fs.openSync(marker(r,"claimed"),"wx",0o600));
          fs.unlinkSync(marker(r,"available"));
          // The Linux host can flush directory updates. Windows cannot
          // fsync directory handles in the cross-platform test suite.
          if (process.platform !== "win32") {
            const fd = fs.openSync(state, "r");
            try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
          }
          return r.id;
        } catch (err) {
          if (!["ENOENT","EEXIST"].includes(err.code)) throw err;
        }
      }
      return null;
    },
    async list(rooms, jobs) {
      await Promise.all([...assignments.values()].map(async row => {
        if (!enrolled(row)) return;
        if (Object.hasOwn(jobs,row.id) || rooms.some(r=>r.communityServerId===row.id))
          throw new Error("Room already assigned to shared runtime");
        try {
          const {status,data} = await send(row,"GET","/managed");
          if (status !== 200 || !Array.isArray(data.rooms) || data.rooms.length > 1 ||
              Object.keys(data.jobs).some(id => id !== row.id)) throw new Error("Invalid inventory");
          const room = data.rooms.length ? project(row,data.rooms[0]) : null;
          const job = data.jobs[row.id];
          if (job) jobs[row.id] = { status:job.status, error:job.error, at:job.at, ...(room ? { room } : {}) };
          if (room) rooms.push(room);
        } catch {
          // Unknown occupancy must not cause a second launch on the shared host.
          jobs[row.id] = { status:"pending", unreachable:true, error:"Private agent unavailable" };
        }
      }));
      return { rooms, jobs };
    },
    async route(id, method, path, body) {
      const row = assignments.get(id);
      if (!row || !enrolled(row) || !row.scope.route(method,path) ||
          (row.pool && path === "/managed" && (!Number.isInteger(body?.settings?.maxPlayers) ||
            body.settings.maxPlayers < 2 || body.settings.maxPlayers > row.maxSlots)) ||
          (path === "/managed" && !row.scope.start(body)) ||
          (path.endsWith("/world-backups") && body?.gameSlug !== row.game)) {
        return { status:403, data:{error:"Private room assignment mismatch"} };
      }
      try {
        const response = await send(row,method,path,body);
        if (path === "/managed" && response.data.room)
          response.data.room = project(row,response.data.room);
        // Vanilla Valheim has a fixed ten-seat pool. A native log summary
        // supplies only the player count. Never infer an unknown count.
        if (row.pool && row.game === "valheim" && path.endsWith("/players") &&
            response.status === 200 && response.data.maxPlayers == null)
          response.data.maxPlayers = row.maxSlots;
        return response;
      } catch {
        return { status:503, data:{error:"Private agent unavailable"} };
      }
    },
  };
}
