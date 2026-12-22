/** Party and community rooms for Firestorm. Rentals keep the isolated customer runtime in managedRooms.js. */
import fs from "node:fs";
import path from "node:path";

const BOOTSTRAP = "/usr/local/libexec/playbound-customer-firestorm";

/** Exact values the bootstrap accepts. Unknown maps fall back to the first stock map. */
export function firestormPartyConfig(ctx, maps, cap) {
  const settings = ctx.settings || {};
  const players = Number(settings.maxPlayers);
  return {
    name: String(ctx.name || "PlayBound").replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, 30) || "PlayBound",
    map: maps.includes(settings.map) ? settings.map : maps[0],
    maxPlayers: Number.isInteger(players) ? Math.max(2, Math.min(cap, players)) : cap,
  };
}

export function withFirestormParties(rental, { root, home, maps, cap, bootstrap = BOOTSTRAP }) {
  const engine = path.join(root, "firestorm");
  const isParty = ctx => Boolean(ctx?.partyId && !ctx.customerOwned && !ctx.identityProfile);
  // A Wine prefix takes 1.6 GB, so rooms own a folder per port rather than per
  // party. Port leases stop two rooms from sharing one.
  const folder = port => path.join(home, "firestorm-servers", `party-${port}`);
  const installed = file => fs.statSync(file, { throwIfNoEntry: false })?.isFile();
  return {
    ...rental,
    resolveBinary: (candidates, ctx) => {
      const binary = candidates.find(installed) ?? null;
      if (!isParty(ctx) || !binary) return binary;
      return installed(path.join(engine, "redist/wine-mono-8.1.0-x86.msi")) && installed(bootstrap) ? "/usr/bin/python3" : null;
    },
    prepareSpawn: async (port, ctx) => {
      if (isParty(ctx)) fs.mkdirSync(folder(port), { recursive: true, mode: 0o700 });
    },
    // Must match WINEPREFIX in tools/customer-firestorm.py.
    winePrefix: (port, ctx) => isParty(ctx) ? path.join(folder(port), "home/wine") : null,
    cwd: (port, ctx) => isParty(ctx) ? folder(port) : rental.cwd(port, ctx),
    args: (port, ctx) => isParty(ctx)
      ? ["-I", bootstrap, engine, path.join(folder(port), "runtime"), String(port), JSON.stringify(firestormPartyConfig(ctx, maps, cap))]
      : rental.args(port, ctx),
  };
}
