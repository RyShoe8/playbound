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
  ["MP_COOP_m01.Stratis", { archive: "missions_f.pbo", slots: 10 }],
  ["MP_COOP_m02.Stratis", { archive: "missions_f.pbo", slots: 7 }],
  ["MP_COOP_m03.Altis", { archive: "missions_f_gamma.pbo", slots: 10 }],
  ["MP_COOP_m04.Stratis", { archive: "missions_f_beta.pbo", slots: 11 }], // includes Zeus
  ["MP_Warlords_01.Altis", { archive: "missions_f_warlords.pbo", slots: 32 }],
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
  // Apply the mission limit to this launch only. Switching back to a bigger
  // mission must restore the allocated slots without editing the subscription.
  return { name, password, mission, maxPlayers: Math.min(s.maxPlayers, missions.get(mission).slots) };
}

function readableContent(file, maxBytes = Infinity) {
  const stat = fs.lstatSync(file, {throwIfNoEntry:false});
  if (!stat?.isFile() || !stat.size || stat.size > maxBytes || fs.realpathSync(file) !== file) return false;
  fs.accessSync(file, fs.constants.R_OK);
  return true;
}

// Only a private staging operator can supply this preset. Never accept a path,
// mission name or role count from the party as a replacement for the preset.
function conversionMission(base, requested) {
  const preset = path.join(base, "playbound-cwr.json");
  if (!readableContent(preset, 2048)) throw Error("A reviewed Cold War Rearmed III mission is required");
  const { template, slots } = JSON.parse(fs.readFileSync(preset, "utf8")) ?? {};
  if (typeof template !== "string" || !/^[a-z0-9_-]{1,64}\.[a-z0-9_-]{1,32}$/.test(template) ||
      /^mp_(?:coop_m0[1-4]|warlords_(?:official_)?01)\./.test(template) ||
      !Number.isInteger(slots) || slots < 2 || slots > 32 ||
      (requested != null && requested !== template) ||
      !readableContent(path.join(base, "mpmissions", template + ".pbo"))) {
    throw Error("Invalid or missing Cold War Rearmed III mission");
  }
  return { template, slots };
}

function missionConfig(base, ctx) {
  const requested = ctx.settings?.mission;
  if (ctx.editionSlug === "cold-war-rearmed-iii") return conversionMission(base, requested);
  const template = requested ?? "MP_COOP_m01.Stratis";
  const mission = missions.get(template);
  if (!mission) throw Error("Unsupported Arma 3 mission");
  if (!readableContent(path.join(base, "addons", mission.archive))) {
    throw Error("Missing Arma 3 mission archive: " + mission.archive);
  }
  // A partial server extraction can retain .bisign files and pass a
  // Steam query even when the base game cannot load its characters.
  if (!readableContent(path.join(base, "addons", "characters_f.pbo"))) {
    throw Error("Missing Arma 3 base content: characters_f.pbo");
  }
  // Keep saved mission IDs stable. Warlords registers a different class
  // from its directory name, which the server silently skips as a template.
  const missionClass = template === "MP_Warlords_01.Altis" ? "MP_Warlords_official_01.Altis" : template;
  return { template: missionClass, slots: mission.slots };
}

function mods(ctx) {
  if (ctx.mod) throw new Error("Custom Arma 3 mod lists are not enabled");
  if (ctx.editionSlug === "cold-war-rearmed-iii") {
    if (ctx.managed || ctx.customerOwned) throw new Error("Cold War Rearmed III is restricted to private staging parties");
    return cwrMods;
  }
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
      const dependencies = mods(ctx);
      for (const folder of ["addons", "keys", ...dependencies.map(id => "workshop/" + id + "/addons")]) {
        const target = path.join(base, folder);
        if (!fs.lstatSync(target, {throwIfNoEntry:false})?.isDirectory() || fs.realpathSync(target) !== target)
          throw new Error("Missing Arma 3 content: " + folder);
        const files = fs.readdirSync(target);
        const ext = folder === "keys" ? ".bikey" : ".pbo";
        if (!files.length || (dependencies.length && !files.some(name =>
          name.endsWith(ext) && name === name.toLowerCase() && readableContent(path.join(target, name)))))
          throw new Error("Missing Arma 3 content: " + folder);
      }
      const cap = playerLimit(ctx);
      const requested = ctx.settings?.maxPlayers ?? cap;
      if (!Number.isInteger(requested) || requested < 2 || !Number.isInteger(cap) || cap < 2) throw new Error("Invalid player limit");
      const { template, slots } = missionConfig(base, ctx);
      const text = [
        "hostname=" + quoted(ctx.name || "Arma 3") + ";",
        "password=" + quoted(ctx.settings?.password || "") + ";",
        "maxPlayers=" + Math.min(requested, cap, slots) + ";",
        "verifySignatures=2;", "BattlEye=1;", "persistent=0;",
        'class Missions { class PlayBound { template=' + quoted(template) + '; difficulty="Regular"; }; };',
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
