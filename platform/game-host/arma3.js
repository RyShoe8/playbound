import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

// Linux Steam server app 233780. The operator provisions licensed files.
// Do not use the Cold War Assault server or silently substitute the base game
// when a group requests the Workshop conversion.
const cwrMods = ["450814997", "497660133", "497661914", "541888371", "583496184", "2316343124"];

function mods(ctx) {
  if (ctx.mod) throw new Error("Custom Arma 3 mod lists are not enabled");
  if (ctx.editionSlug === "cold-war-rearmed-iii") return cwrMods;
  if (!ctx.editionSlug || ["official", "base"].includes(ctx.editionSlug)) return [];
  throw new Error("Unrecognized Arma 3 edition");
}

function quoted(value) {
  if (typeof value !== "string" || value.length > 100 || /["\\\x00-\x1f\x7f]/.test(value)) {
    throw new Error("Invalid Arma 3 server setting");
  }
  return '"' + value + '"';
}

export function createArma3Recipe({ gamesRoot, homeRoot, playerLimit }) {
  const base = path.join(gamesRoot, "arma-3");
  const binary = path.join(base, "arma3server_x64");
  function room(ctx) {
    const id = ctx.communityServerId || ctx.partyId;
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id || "")) throw new Error("Missing Arma 3 room identity");
    return path.join(homeRoot, "arma-3", id);
  }
  return {
    portStart: 2402, portEnd: 2425, portStride: 6, portSpan: 6, protocol: "udp",
    binaries: [binary], cwd: () => base, startupReadyTimeoutMs: 120000,
    spawnEnv: (_, ctx) => ({ HOME: room(ctx) }),
    prepareSpawn(_, ctx) {
      if (ctx.customerOwned) throw new Error("Arma 3 customer isolation has not been verified");
      const dir = room(ctx);
      fs.accessSync(binary, fs.constants.X_OK);
      for (const folder of ["addons", "keys", ...mods(ctx).map(id => "workshop/" + id + "/addons")]) {
        const target = path.join(base, folder);
        if (fs.realpathSync(target) !== target || !fs.readdirSync(target).length) throw new Error("Missing Arma 3 content: " + folder);
      }
      const cap = playerLimit(ctx);
      const requested = ctx.settings?.maxPlayers ?? cap;
      if (!Number.isInteger(requested) || requested < 2 || !Number.isInteger(cap) || cap < 2) throw new Error("Invalid player limit");
      const text = [
        "hostname=" + quoted(ctx.name || "Arma 3") + ";",
        "password=" + quoted(ctx.settings?.password || "") + ";",
        "maxPlayers=" + Math.min(requested, cap) + ";",
        "verifySignatures=2;", "BattlEye=1;", "persistent=0;",
      ].join("\n") + "\n";
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (fs.realpathSync(dir) !== dir) throw new Error("Invalid Arma 3 profile directory");
      const temp = path.join(dir, randomUUID());
      fs.writeFileSync(temp, text, { flag: "wx", mode: 0o600 });
      fs.renameSync(temp, path.join(dir, "server.cfg"));
    },
    args(port, ctx) {
      const folders = mods(ctx).map(id => "workshop/" + id);
      return ["-port=" + port, "-config=" + path.join(room(ctx), "server.cfg"),
        "-profiles=" + room(ctx), "-name=server", ...(folders.length ? ["-mod=" + folders.join(";")] : [])];
    },
    async waitReady(room, child, timeout, query) {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline && child.exitCode === null && child.signalCode === null) {
        if (await query(room)) return child.exitCode === null && child.signalCode === null;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      return false;
    },
  };
}
