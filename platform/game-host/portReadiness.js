import fs from "node:fs";

/** Check the kernel socket table without briefly claiming the port ourselves.
 * A bind probe during startup can race the game and crash it with EADDRINUSE. */
export function procNetHasPort(contents, port, tcp = false) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  for (const line of contents.split("\n").slice(1)) {
    const fields = line.trim().split(/\s+/);
    const local = fields[1];
    if (!local?.includes(":")) continue;
    const boundPort = Number.parseInt(local.slice(local.lastIndexOf(":") + 1), 16);
    if (boundPort === port && (!tcp || fields[3] === "0A")) return true;
  }
  return false;
}

export function isLinuxPortBound(port, protocol, readFile = fs.readFileSync) {
  const families = protocol === "tcp" ? ["tcp", "tcp6"]
    : protocol === "udp" ? ["udp", "udp6"]
      : ["tcp", "tcp6", "udp", "udp6"];
  for (const family of families) {
    try {
      if (procNetHasPort(readFile(`/proc/net/${family}`, "utf8"), port, family.startsWith("tcp"))) return true;
    } catch {
      // A missing IPv6 table is normal on hosts with IPv6 disabled.
    }
  }
  return false;
}

/** Private world creation may need longer under a tenant CPU fence. */
export function startupReadyTimeout(recipe, identityProfile) {
  const value=Number(identityProfile ? recipe.identityStartupReadyTimeoutMs ?? recipe.startupReadyTimeoutMs : recipe.startupReadyTimeoutMs);
  return Number.isFinite(value) && value>0 ? value : 10_000;
}

export function createPortReservations(isFree) {
  const leases = new Map();

  function range(recipe, port) {
    const stride = Math.max(1, Number(recipe.portStride) || 1);
    return {
      first: port,
      last: port + Math.max(1, Number(recipe.portSpan) || (stride > 1 ? 2 : 1)) - 1,
      protocol: recipe.protocol || "both",
    };
  }

  return {
    async allocate(recipe, slug) {
      const stride = Math.max(1, Number(recipe.portStride) || 1);
      for (let port = recipe.portStart; port <= recipe.portEnd; port += stride) {
        const key = slug + ":" + port;
        const candidate = range(recipe, port);
        if (candidate.last > recipe.portEnd) break;
        const overlaps = [...leases.values()].some(other =>
          candidate.first <= other.last && other.first <= candidate.last &&
          (candidate.protocol === other.protocol || candidate.protocol === "both" || other.protocol === "both"));
        if (leases.has(key) || overlaps) continue;

        // A second startup can enter as soon as the first OS probe yields.
        leases.set(key, candidate);
        let verified = false;
        try {
          let probe = port;
          while (probe <= candidate.last && await isFree(probe, candidate.protocol)) probe++;
          verified = probe > candidate.last;
          if (verified) return port;
        } finally {
          if (!verified) leases.delete(key);
        }
      }
      return null;
    },
    recover(recipe, slug, port) {
      leases.set(slug + ":" + port, range(recipe || {}, port));
    },
    release(slug, port) {
      leases.delete(slug + ":" + port);
    },
  };
}
