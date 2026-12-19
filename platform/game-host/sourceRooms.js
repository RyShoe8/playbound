import {sourceCommands} from "./roomRules.js";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { randomBytes } from "node:crypto";

// One operator-only room per installation. Do not share writable Source
// directories between tenants. RCON credentials never enter the argument list.
const definitions = createRequire(import.meta.url)("./sourceRooms.json");

export function sourceRecipes(gamesRoot) {
  return Object.fromEntries(Object.entries(definitions).map(([slug, spec]) => {
    const { game, binary, port, maps, cap } = spec;
    const root = path.join(gamesRoot, slug);
    const cfg = path.join(root, game, "cfg");
    const config = path.join(cfg, "playbound-private.cfg");
    function settings(requested, ctx) {
      if (requested !== port || ctx.customerOwned || !ctx.testSpawn) throw new Error("Private Source staging only");
      const { map = maps[0], maxPlayers = cap, mp_timelimit = 0 } = ctx.settings || {};
      if (!maps.includes(map) || !Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > cap ||
          !Number.isInteger(mp_timelimit) || mp_timelimit < 0 || mp_timelimit > 600) throw new Error("Invalid Source settings");
      return { map, maxPlayers, mp_timelimit };
    }
    return [slug, {
      portStart: port, portEnd: port, protocol: "udp", rcon: "source",
      binaries: [path.join(root, binary)], cwd: () => root, startupReadyTimeoutMs: 90000,
      spawnEnv: () => ({
        HOME: path.join(root, ".pb-home"),
        LD_LIBRARY_PATH: [root, ...(game === "fof" ? [path.join(root, "bin/linux64")] : []), path.join(root, "bin")].join(":"),
      }),
      prepareSpawn(requested, ctx) {
        const { map, mp_timelimit } = settings(requested, ctx);
        if (!/^[A-Za-z0-9_-]{20,64}$/.test(ctx.rconPassword || "")) throw new Error("Source requires a private console secret");
        if (fs.realpathSync(cfg) !== path.resolve(cfg) || !fs.statSync(path.join(root, game, "maps", map + ".bsp")).isFile())
          throw new Error("Missing or unsafe Source installation");
        // Portable masters restore read-only. Only the staged config folder
        // needs write access for the generated console credentials.
        if (process.platform === "linux") fs.chmodSync(cfg, 0o700);
        const name = String(ctx.name || "PlayBound").replace(/[^a-zA-Z0-9 ._-]/g, "").trim().slice(0, 40) || "PlayBound";
        const temp = config + "." + randomBytes(12).toString("hex");
        fs.writeFileSync(temp, [
          'hostname "' + name + '"', 'rcon_password "' + ctx.rconPassword + '"',
          "sv_lan 1", "mp_timelimit " + mp_timelimit, ...sourceCommands(slug,ctx.settings), "",
        ].join("\n"), { flag: "wx", mode: 0o600 });
        fs.renameSync(temp, config);
        fs.mkdirSync(path.join(root, ".pb-home"), {recursive: true, mode: 0o700});
      },
      args(requested, ctx) {
        const { map, maxPlayers } = settings(requested, ctx);
        return ["-game", game, "-strictportbind", "-ip", "127.0.0.1", "-port", String(port),
          "+clientport", String(port + 1000), "-nohltv", "-nomaster", "+sv_lan", "1",
          "+servercfgfile", path.basename(config), "-maxplayers", String(maxPlayers), "+map", map];
      },
      afterStartCommands(ctx) {
        // FoF applies mode defaults after server.cfg on the first map.
        return ["mp_timelimit " + settings(port, ctx).mp_timelimit,...sourceCommands(slug,ctx.settings)];
      },
      cleanupTestConfig() {
        if (fs.existsSync(cfg) && fs.realpathSync(cfg) === path.resolve(cfg))
          fs.rmSync(config, { force: true });
      },
    }];
  }));
}


export function parseSourcePlayers(status) {
  const match = /^players\s*:\s*(\d+)\s+humans?,\s*(\d+)\s+bots?\s+\((\d+) max\)/im.exec(status);
  if (!match) return null;
  const [, players, bots, maxPlayers] = match.map(Number);
  return maxPlayers > 0 && players + bots <= maxPlayers ? { players, bots, maxPlayers } : null;
}
