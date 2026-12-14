import https from "node:https";
import { setTimeout as sleep } from "node:timers/promises";

const clientTokens = new WeakMap();

function requestData(port, operation, data, timeoutMs, token) {
  return new Promise(resolve => {
    // The engine generates a self-signed certificate. Requests stay on loopback.
    const req = https.request({
      hostname: "127.0.0.1", port, path: "/api/v1", method: "POST",
      agent: false, rejectUnauthorized: false, signal: AbortSignal.timeout(timeoutMs),
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("error", () => resolve(null));
      res.on("data", chunk => {
        body += chunk;
        if (body.length > 8192) { resolve(null); res.destroy(); }
      });
      res.on("end", () => {
        try { resolve({ status: res.statusCode, data: res.statusCode === 200 ? JSON.parse(body)?.data : null }); }
        catch { resolve(null); }
      });
    });
    req.on("error", () => resolve(null));
    req.end(JSON.stringify({ function: operation, data }));
  });
}

export async function waitForSatisfactory(room, child, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
    const reply = await requestData(room.port, "HealthCheck", { clientCustomData: "" }, Math.max(1, Math.min(2500, deadline - Date.now())));
    if (reply?.data?.health === "healthy") return true;
    await sleep(Math.max(0, Math.min(500, deadline - Date.now())));
  }
  return false;
}

export function parseSatisfactoryOccupancy(state) {
  const players = state?.numConnectedPlayers, maxPlayers = state?.playerLimit;
  if (!Number.isSafeInteger(players) || !Number.isSafeInteger(maxPlayers) ||
      players < 0 || maxPlayers < 1 || players > maxPlayers) return null;
  return { players, maxPlayers, bots: 0 };
}

export async function querySatisfactoryOccupancy(room) {
  if (!Number.isInteger(room.port) || room.port < 1 || room.port > 65535) return null;
  let token = clientTokens.get(room);
  if (!token) {
    const login = await requestData(room.port, "PasswordlessLogin", { minimumPrivilegeLevel: "Client" }, 1500);
    token = login?.data?.authenticationToken;
    if (typeof token !== "string" || !token.length || token.length > 4096 || /[^!-~]/.test(token)) return null;
    clientTokens.set(room, token);
  }
  const reply = await requestData(room.port, "QueryServerState", {}, 1500, token);
  if (reply?.status === 401 || reply?.status === 403) clientTokens.delete(room);
  return parseSatisfactoryOccupancy(reply?.data?.serverGameState);
}
