"use strict";

// Pulse times the host from this PC. Never call it a packet-loss measurement,
// or mix it with the server browser's TCP fallback or a location estimate.
const { isIPv4 } = require("node:net");
const { Resolver } = require("node:dns/promises");
const { networkInterfaces } = require("node:os");
const { spawn } = require("node:child_process");
const { isPrivateIPv4 } = require("./portMapping");

function publicHost(host) {
  if (!isIPv4(host) || isPrivateIPv4(host)) return false;
  const [a,b,c] = host.split(".").map(Number);
  return a > 0 && a < 224 &&
    !(a === 192 && ((b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}

function parsePingMs(text) {
  // Match the actual echo line first. Timeout messages can contain numbers.
  const reply = text.match(/\b(?:time|zeit|temps|tiempo|tempo|tijd)\s*[=<]\s*(\d+(?:[.,]\d+)?)\s*ms/i)
    || text.match(/(?:Average|Mittelwert|Moyenne|Media)\s*=\s*(\d+(?:[.,]\d+)?)\s*ms/i);
  return reply ? Math.max(1, Math.round(Number(reply[1].replace(",", ".")))) : null;
}

// Shared with the existing server browser. One process, one echo, hard deadline.
function icmpPingMs(host, timeout = 1500) {
  return new Promise(resolve => {
    let child, output = "", done = false;
    const finish = ms => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(ms);
    };
    const timer = setTimeout(() => {
      try { child?.kill(); } catch { /* already exited */ }
      finish(null);
    }, timeout + 50);
    const args = process.platform === "win32"
      ? ["-n", "1", "-4", "-w", String(timeout), host]
      : ["-n", "-c", "1", ...(process.platform === "darwin" ? [] : ["-4"]), "-W",
          String(process.platform === "darwin" ? timeout : Math.ceil(timeout / 1000)), host];
    try {
      child = spawn("ping", args, { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
      child.stdout.on("data", chunk => { output += chunk; });
      child.once("error", () => finish(null));
      child.once("close", code => finish(code === 0 ? parsePingMs(output) : null));
    } catch { finish(null); }
  });
}

function connectionKey() {
  return Object.values(networkInterfaces()).flat().filter(n => n && !n.internal && n.family === "IPv4")
    .map(n => n.address).sort().join(",");
}

function publicName(host) {
  return typeof host === "string" && host.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host) &&
    !/\.(?:localhost|local|lan|internal|home|arpa|invalid|test|example|onion)$/i.test(host);
}

// Public directories can use a hostname. Only time an unambiguous public
// IPv4 result. A timeout or a mix of addresses tells us nothing useful.
function resolvePublicName(host) {
  return new Resolver({ timeout: 300, tries: 1 }).resolve4(host + ".");
}

function validCandidate(c) {
  return c && typeof c.id === "string" && c.id.length > 0 && c.id.length <= 256 &&
    (publicHost(c.host) || publicName(c.host)) && Number.isInteger(c.port) && c.port > 0 && c.port <= 65535;
}

function pickMeasured(candidates, hits) {
  const times = new Map(hits.map(h => [h.id, h.ms]));
  const eligible = candidates.filter(c => {
    if (!validCandidate(c) || !Number.isInteger(c.players) || !Number.isInteger(c.maxPlayers)
      || c.players <= 0 || c.players >= c.maxPlayers) return false;
    const ms = times.get(c.id);
    return Number.isFinite(ms) && ms >= 0 && ms <= 100;
  });
  // Preserve populated matches. For comparably fast choices the existing
  // geographic/population order remains the tie breaker.
  const busy = eligible.filter(c => c.players / c.maxPlayers >= .25);
  const pool = busy.length ? busy : eligible;
  const fastest = Math.min(...pool.map(c => times.get(c.id)));
  const best = pool.find(c => times.get(c.id) <= fastest + 5);
  return best ? { ...best, latencyMs: times.get(best.id), latencySource: "host" } : null;
}

function createPulse({ enabled, ping = icmpPingMs, now = Date.now, network = connectionKey, resolve = resolvePublicName }) {
  const cache = new Map(), active = new Map(), grants = new Map();
  let connection;

  async function sample(host) {
    const saved = cache.get(host);
    if (saved && saved.until > now()) return saved.ms;
    if (active.has(host)) return active.get(host);
    if (active.size >= 4) return null;
    const key = connection;
    const job = Promise.resolve().then(async () => {
      if (publicHost(host)) return ping(host, 850);
      if (!publicName(host)) return null;
      const started = now();
      const ips = await resolve(host);
      if (ips?.length !== 1 || !publicHost(ips[0]) || connection !== key || !enabled() || now() - started > 350) return null;
      return ping(ips[0], 550);
    }).catch(() => null).then(ms => {
      if (connection !== key || !enabled() || !Number.isInteger(ms) || ms < 0 || ms > 1200) return null;
      if (cache.size >= 64) cache.delete(cache.keys().next().value);
      cache.set(host, { ms, until: now() + 30000 });
      return ms;
    }).finally(() => active.delete(host));
    active.set(host, job);
    return job;
  }

  async function measure(candidates, deadline = 1050) {
    if (!enabled() || !Array.isArray(candidates) || candidates.length > 4) return [];
    let timer;
    const hits = [];
    try {
      const key = network();
      if (connection !== key) { connection = key; cache.clear(); }
      await Promise.race([
        Promise.all(candidates.filter(validCandidate).map(async c => {
          const ms = await sample(c.host);
          if (ms != null) hits.push({ id: c.id, ms });
        })),
        new Promise(resolve => { timer = setTimeout(resolve, deadline); }),
      ]);
      return enabled() && key === connection ? hits.slice() : [];
    } catch { return []; }
    finally { clearTimeout(timer); }
  }

  // A renderer can request a party measurement only for a server in the
  // authenticated response it just received. Never trust a renderer host.
  function rememberRound(response) {
    const round = response?.pulse;
    if (enabled() && Array.isArray(round?.candidates) && round.candidates.length <= 4) {
      grants.clear();
      for (const c of round.candidates.filter(validCandidate)) {
        grants.set(c.id, { ...c, until: now() + Math.min(2500, Math.max(0, Number(round.remaining))) });
      }
    }
    return response;
  }

  async function partyPings(request, budget) {
    if (!enabled() || !Array.isArray(request) || request.length > 4) return [];
    // Leave time to send the answer even if a host blocks ICMP.
    const deadline = Number.isFinite(budget) ? Math.min(1050, budget - 120) : 1050;
    if (deadline <= 0) return [];
    const allowed = [];
    for (const c of request) {
      const grant = grants.get(c?.id);
      if (grant && grant.until > now() && grant.host === c.host && grant.port === c.port) {
        allowed.push(grant);
        grants.delete(c.id);
      }
    }
    return measure(allowed, deadline);
  }

  async function select(result) {
    if (!Array.isArray(result?.candidates)) return result;
    const { candidates, ...fallback } = result;
    if (!enabled() || !candidates.length || candidates.length > 4) return fallback;
    const hits = await measure(candidates);
    if (!hits.length || !enabled()) return fallback;
    const server = pickMeasured(candidates, hits);
    if (server) {
      // Never return the previous choice's URL alongside a new endpoint.
      return { canDirectJoin: result.canDirectJoin, server };
    }
    if (fallback.server && hits.some(hit => hit.id === fallback.server.id && hit.ms > 100)) {
      return { server: null, canDirectJoin: result.canDirectJoin, reason: "none-suitable" };
    }
    return fallback;
  }
  return { select, rememberRound, partyPings };
}

module.exports = { createPulse, icmpPingMs, publicHost, parsePingMs, pickMeasured };
