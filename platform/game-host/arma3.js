import fs from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { inventoryProbe } from "./provisionPrivateMaster.js";

// Linux Steam server app 233780. The operator provisions licensed files.
// Do not use the Cold War Assault server or silently substitute the base game
// when a group requests the Workshop conversion.
const cwrMods = ["450814997", "497660133", "497661914", "541888371", "583496184", "2316343124"];

// Built-in multiplayer templates verified in Steam tool 233780's missions_f PBOs.
const missions = new Map([
  ["MP_COOP_m01.Stratis", "missions_f.pbo"],
  ["MP_COOP_m02.Stratis", "missions_f.pbo"],
  ["MP_COOP_m03.Altis", "missions_f_gamma.pbo"],
  ["MP_COOP_m04.Stratis", "missions_f_beta.pbo"],
  ["MP_Warlords_01.Altis", "missions_f_warlords.pbo"],
]);

export function privateArmaSettings(port, ctx) {
  const s = ctx.settings || {};
  if (ctx.identityProfile !== "arma-3-unix-v1" || ![2402,2408,2414,2420].includes(port) || mods(ctx).length)
    throw Error("Unsupported private Arma 3 profile");
  const mission = s.mission ?? "MP_COOP_m01.Stratis";
  if (!missions.has(mission) || !Number.isInteger(s.maxPlayers) || s.maxPlayers < 2 || s.maxPlayers > 32)
    throw Error("Invalid private Arma 3 mission or player count");
  const name = ctx.name || "PlayBound";
  const password = s.password ?? "";
  quoted(name);
  quoted(password);
  if (/[;{}]/.test(name + password)) throw Error("Invalid private server setting");
  return { name, password, mission, maxPlayers: s.maxPlayers };
}

function missionConfig(base, ctx) {
  const requested = ctx.settings?.mission;
  if (ctx.editionSlug === "cold-war-rearmed-iii") {
    if (requested) throw Error("A reviewed Cold War Rearmed III mission is required");
    return [];
  }
  const template = requested ?? "MP_COOP_m01.Stratis";
  const archive = missions.get(template);
  if (!archive) throw Error("Unsupported Arma 3 mission");
  const file = path.join(base, "addons", archive);
  if (!fs.lstatSync(file, {throwIfNoEntry:false})?.isFile() || fs.realpathSync(file) !== file) {
    throw Error("Missing Arma 3 mission archive: " + archive);
  }
  // Keep saved mission IDs stable. Warlords registers a different class
  // from its directory name, which the server silently skips as a template.
  const missionClass = template === "MP_Warlords_01.Altis" ? "MP_Warlords_official_01.Altis" : template;
  return ['class Missions { class PlayBound { template=' + quoted(missionClass) + '; difficulty="Regular"; }; };'];
}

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

export function createArma3Recipe({ gamesRoot, homeRoot, playerLimit, onDemand = inventoryProbe() }) {
  const base = path.join(gamesRoot, "arma-3");
  // Use the volume the Unix supervisor runs. Looking up the portable copy
  // would restore the same game twice and test a different installation.
  const pinned = "/usr/local/libexec/playbound-isolated-arma-3-data-v1/arma3server_x64";
  const privateVolume = process.env.PLAYBOUND_ARMA3_STAGING !== "1" &&
    !["--forge-local", "--forge-qualify"].includes(process.argv[2]) && onDemand([pinned]);
  const binary = privateVolume ? pinned : path.join(base, "arma3server_x64");
  function room(ctx) {
    const id = ctx.communityServerId || ctx.partyId;
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id || "")) throw new Error("Missing Arma 3 room identity");
    return path.join(homeRoot, "arma-3", id);
  }
  return {
    portStart: 2402, portEnd: 2425, portStride: 6, portSpan: 6, protocol: "udp",
    ...(privateVolume ? { requiresVolumeReceipt: true, startupTestOptions() {
      return {
        communityServerId: randomBytes(12).toString("hex"), partyId: null,
        customerOwned: true, identityProfile: "arma-3-unix-v1",
        settings: { maxPlayers: 4, password: randomBytes(12).toString("hex"), mission: "MP_COOP_m01.Stratis" },
      };
    }} : {}),
    binaries: [binary], cwd: (_, ctx) => ctx?.customerOwned ? "/" : base, startupReadyTimeoutMs: 120000,
    spawnEnv: (_, ctx) => ({ HOME: room(ctx), LD_LIBRARY_PATH: base }),
    prepareSpawn(port, ctx) {
      if (ctx.customerOwned) { privateArmaSettings(port, ctx); return; }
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
        ...missionConfig(base, ctx),
      ].join("\n") + "\n";
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (fs.realpathSync(dir) !== dir) throw new Error("Invalid Arma 3 profile directory");
      const temp = path.join(dir, randomUUID());
      fs.writeFileSync(temp, text, { flag: "wx", mode: 0o600 });
      fs.renameSync(temp, path.join(dir, "server.cfg"));
    },
    args(port, ctx) {
      if (ctx.customerOwned) { privateArmaSettings(port, ctx); return []; }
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
