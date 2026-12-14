import https from "node:https";
import { setTimeout as sleep } from "node:timers/promises";

function healthy(port, timeoutMs) {
  return new Promise(resolve => {
    // Unauthenticated health check on the private loopback interface. The game
    // generates its own certificate. No administrator credentials are sent.
    const req = https.request({
      hostname: "127.0.0.1", port, path: "/api/v1", method: "POST",
      agent: false, rejectUnauthorized: false, signal: AbortSignal.timeout(timeoutMs),
      headers: { "Content-Type": "application/json" },
    }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("error", () => resolve(false));
      res.on("data", chunk => {
        body += chunk;
        if (body.length > 8192) { resolve(false); res.destroy(); }
      });
      res.on("end", () => {
        try { resolve(res.statusCode === 200 && JSON.parse(body)?.data?.health === "healthy"); }
        catch { resolve(false); }
      });
    });
    req.on("error", () => resolve(false));
    req.end(JSON.stringify({ function: "HealthCheck", data: { clientCustomData: "" } }));
  });
}

export async function waitForSatisfactory(room, child, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
    if (await healthy(room.port, Math.max(1, Math.min(2500, deadline - Date.now())))) return true;
    await sleep(Math.max(0, Math.min(500, deadline - Date.now())));
  }
  return false;
}
