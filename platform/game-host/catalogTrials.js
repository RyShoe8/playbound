// Linux operator tests only. These installations have no public port lease,
// rental profile, customer isolation policy or right to start a party room.
import fs from "node:fs";
import { createHash } from "node:crypto";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseSourcePlayers } from "./sourceRooms.js";

// The customer Source registry is deliberately separate. A new public depot
// can be exercised here without enrolling a single writable tree for rentals.
export const consoleTrials = new Map([
  ["sven-co-op", { game: "svencoop", binary: "svends_i686", map: "svencoop1", port: 28130 }],
  ["dystopia", { game: "dystopia", binary: "bin/linux32/srcds", map: "dys_broadcast", port: 28110 }],
  ["zombie-panic-source", { game: "zps", binary: "srcds_linux", map: "zps_asylum", port: 28120 }],
  ["pirates-vikings-and-knights-ii", { game: "pvkii", binary: "srcds_linux32", map: "bt_island", port: 28160 }],
  ["pre-fortress-2", { game: "pf2", binary: "srcds_linux", map: "ctf_2fort", port: 28246, sdk2013: true }],
]);

// Only for private tests against the operator's own complete, patched data.
// Jedi Academy has its own stricter release and map checks in academy_room.py.
const packs = (prefix, end) => Array.from({ length: end + 1 }, (_, i) => prefix + i + ".pk3");
export const idTechTrials = new Map([
  ["quake-iii-arena", { binary: "ioq3ded", folder: "baseq3", files: packs("pak", 8),
    map: "q3dm1", mode: 0, port: 28248 }],
  ["return-to-castle-wolfenstein", { binary: "iowolfded.x86_64", folder: "main",
    files: ["mp_bin.pk3", ...packs("mp_pak", 5), ...packs("mp_pakmaps", 6)],
    map: "mp_beach", mode: 5, port: 28250 }],
]);

function idTechTrial(root, spec) {
  let home;
  const data = path.join(root, spec.folder);
  function missing() {
    if (!fs.lstatSync(data, { throwIfNoEntry: false })?.isDirectory()) return spec.folder;
    return spec.files.find(name => {
      const info = fs.lstatSync(path.join(data, name), { throwIfNoEntry: false });
      return !info?.isFile() || !info.size;
    });
  }
  const recipe = trial(root, spec.binary, spec.port, slots => {
    if (!home) throw Error("Missing temporary test profile");
    return [
      "+set", "fs_basepath", root, "+set", "fs_homepath", home,
      "+set", "net_ip", "127.0.0.1", "+set", "net_port", String(spec.port),
      "+set", "dedicated", "1", "+set", "sv_maxclients", String(slots),
      "+set", "sv_allowDownload", "0", "+set", "sv_pure", "1",
      "+set", "bot_enable", "0", "+set", "g_gametype", String(spec.mode), "+map", spec.map,
    ];
  });
  return {
    ...recipe,
    startupTestBlocker() {
      const file = missing();
      return file ? "Missing licensed game data: " + file : recipe.startupTestBlocker();
    },
    prepareSpawn(port, ctx) {
      requireTrial(port, ctx, spec.port);
      if (home) throw Error("Test already in progress");
      const reason = this.startupTestBlocker();
      if (reason) throw Error(reason);
      home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-idtech-"));
    },
    spawnEnv: () => ({ HOME: home }),
    cleanupTestConfig() {
      if (home) fs.rmSync(home, { recursive: true, force: true });
      home = undefined;
    },
  };
}

// ZPS build 3188 returns an empty response to "status". Require all three
// independent console replies, including the map, before accepting a count.
export function parseZombiePanicStatus(map, users, limit) {
  if (!/^"host_map" = "zps_asylum"/m.test(map)) return null;
  const players = Number(/^(\d+) users?\s*$/m.exec(users)?.[1]);
  const maxPlayers = Number(/^"maxplayers" is "(\d+)"/m.exec(limit)?.[1]);
  if (!Number.isInteger(players) || !Number.isInteger(maxPlayers) ||
      !maxPlayers || maxPlayers > 64 || players > maxPlayers) return null;
  return { players, maxPlayers };
}

export function parseTrialConsole(slug, text) {
  const spec = consoleTrials.get(slug);
  if (!spec || !new RegExp("^map\\s*:\\s*" + spec.map + "(?:\\s|$)", "im").test(text)) return null;
  const source = parseSourcePlayers(text);
  if (source) return source;
  const active = /^players\s*:\s*(\d+) active\s+\((\d+) max\)/im.exec(text);
  if (!active || Number(active[1]) > Number(active[2]) || !Number(active[2])) return null;
  return { players: Number(active[1]), maxPlayers: Number(active[2]) };
}

function consoleTrial(gamesRoot, slug, spec) {
  const root = path.join(gamesRoot, slug);
  const gameDir = path.join(root, spec.game);
  const libs = spec.game === "pvkii" ? [".", "bin", "bin/sniper-runtime/usr/lib/i386-linux-gnu",
    "bin/sniper-runtime/usr/lib32", "bin/steam", "bin/scout-runtime/usr/lib/i386-linux-gnu", "bin/scout-runtime/usr/lib32"] :
    [".", "bin/linux32", "bin_linux_extra", "bin", spec.game + "/bin", "runtime"];
  const source = spec.game !== "svencoop";
  if (spec.sdk2013) libs.unshift("runtime/sdk2013", "runtime", spec.game + "/bin");
  let config;
  if (managedTrialEnabled(slug)) {
    const launch = (slots, _, port, home) => [
      "-console", "-game", source ? path.join(home, spec.game) : spec.game,
      "-ip", "127.0.0.1", "-port", String(port),
      "-nomaster", "-nohltv", "+sv_lan", "1", "-maxplayers", String(slots), "+maxplayers", String(slots),
      ...(source ? ["+servercfgfile", "pb-trial.cfg"] : []), "+map", spec.map,
    ];
    const base = {
      ...trial(root, spec.binary, spec.port, launch),
      ...(source ? { rcon: "source" } : { stdin: () => "", shutdownCommand: "quit\n" }),
      spawnEnv: () => ({ LD_LIBRARY_PATH: libs.map(dir => path.join(root, dir)).join(":") }),
    };
    return managedTrial(slug, base, launch, (home, _port, _slots, ctx) => {
      if (!fs.statSync(path.join(gameDir, "maps", spec.map + ".bsp")).isFile()) throw Error("Missing trial map");
      // Assets are linked into the room. Refuse staging without a read-only
      // service mount even when the program itself can run unprivileged.
      for (const folder of [root, gameDir]) {
        try { fs.accessSync(folder, fs.constants.W_OK); }
        catch (err) { if (err.code === "EROFS") continue; throw err; }
        throw Error("Read-only game mount required");
      }
      prepareConsoleHome(root, home, spec.game, source ? ctx.rconPassword : null);
    }, true);
  }
  return {
    ...trial(root, spec.binary, spec.port, slots => [
      "-console", "-game", spec.game === "dystopia" ? gameDir : spec.game,
      "-ip", "127.0.0.1", "-port", String(spec.port), "-nomaster", "-nohltv",
      "+sv_lan", "1", "-maxplayers", String(slots), "+maxplayers", String(slots),
      ...(source ? ["+servercfgfile", path.basename(config)] : []), "+map", spec.map,
    ]),
    rcon: source ? "source" : null,
    shutdownCommand: source ? undefined : "quit\n",
    prepareSpawn(port, ctx) {
      requireTrial(port, ctx, spec.port);
      if (spec.sdk2013) {
        for (const file of ["runtime/sdk2013/server_srv.so", "runtime/sdk2013/soundemittersystem.so", "runtime/libstdc++.so.6"]) {
          if (!fs.statSync(path.join(root, file), {throwIfNoEntry:false})?.isFile())
            throw Error("Missing SDK 2013 staging dependency: " + file);
        }
      }
      if (!fs.statSync(path.join(gameDir, "maps", spec.map + ".bsp")).isFile()) throw Error("Missing trial map");
      if (!source) return;
      if (config || !/^[a-zA-Z0-9_-]{20,64}$/.test(ctx.rconPassword || "")) throw Error("Missing private console");
      const file = path.join(gameDir, "cfg", "pb-trial.cfg");
      fs.writeFileSync(file, 'sv_lan 1\nrcon_password "' + ctx.rconPassword + '"\n', {flag:"wx", mode:0o600});
      config = file;
    },
    cleanupTestConfig() {
      if (config) fs.rmSync(config, {force: true});
      config = undefined;
    },
    spawnEnv: () => ({ HOME: root, LD_LIBRARY_PATH: libs.map(dir => path.join(root, dir)).join(":") }),
  };
}

// Private operator service only. Share immutable game assets, never a writable
// console password, log directory, server config or Steam client session.
export function prepareConsoleHome(root, home, game, password) {
  if (![...consoleTrials.values()].some(spec => spec.game === game)) throw Error("Unexpected server package");
  const source = game !== "svencoop";
  if (source && (typeof password !== "string" || !/^[a-zA-Z0-9_-]{20,64}$/.test(password))) {
    throw Error("Missing private console");
  }
  const assets = path.join(root, game);
  const dir = path.join(home, game);
  fs.mkdirSync(dir, { mode: 0o700 });
  fs.mkdirSync(path.join(dir, "logs"), { mode: 0o700 });
  function linkFiles(src, dest, skip) {
    for (const item of fs.readdirSync(src, { withFileTypes: true })) {
      if (skip.includes(item.name) || item.name.startsWith(".") || /\.(?:cfg|log|vdf)$/i.test(item.name)) continue;
      if (!item.isDirectory() && !item.isFile()) continue;
      fs.symlinkSync(path.join(src, item.name), path.join(dest, item.name));
    }
  }
  linkFiles(root, home, [game, "Steam", "steamapps"]);
  linkFiles(assets, dir, ["cfg", "logs", "downloads", "downloadlists"]);
  if (source) {
    const cfg = path.join(dir, "cfg");
    fs.mkdirSync(cfg, { mode: 0o700 });
    for (const name of ["valve.rc", "config_default.cfg"]) {
      fs.copyFileSync(path.join(assets, "cfg", name), path.join(cfg, name), fs.constants.COPYFILE_EXCL);
    }
    fs.writeFileSync(path.join(cfg, "pb-trial.cfg"), 'sv_lan 1\nrcon_password "' + password + '"\n',
      { flag: "wx", mode: 0o600 });
  }
}

// Soldat 2.8.2 REFRESHX. Never log or return the frame (it includes IPs).
// https://wiki.soldat.pl/index.php/Refreshx
// The 32 single-byte IDs after the pings are populated even for bots.
const soldatAddressOffset = 1504 + 32;
export function parseSoldatStatus(frame) {
  if (!Buffer.isBuffer(frame) || frame.length !== 1992 ||
      !frame[1944] || frame[1944] > 16 || frame[1971] > 6) return null;
  const maxPlayers = frame[1972];
  if (!maxPlayers || maxPlayers > 32) return null;
  let players = 0, bots = 0;
  for (let i = 0; i < 32; i++) {
    if (!frame[25 * i]) continue;
    if (frame[25 * i] > 24 || frame[1184 + i] > 5) return null;
    if (frame[1184 + i] === 5) continue; // spectators
    if (frame.readUInt32LE(soldatAddressOffset + i * 4) === 0) bots++;
    else players++;
  }
  return players + bots > maxPlayers ? null : { players, bots, maxPlayers };
}

export function querySoldat(room) {
  if (!/^[a-zA-Z0-9_-]{20,64}$/.test(room.rconPassword || "")) return null;
  return new Promise(resolve => {
    const socket = net.createConnection({host: "127.0.0.1", port: room.port});
    let data = Buffer.alloc(0), requested = false;
    const finish = result => {
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), 3500);
    socket.once("error", () => finish(null));
    socket.once("end", () => finish(null));
    socket.once("connect", () => socket.write(room.rconPassword + "\r\n"));
    socket.on("data", chunk => {
      data = Buffer.concat([data, chunk]);
      if (data.length > 8192) return finish(null);
      if (!requested && data.includes("Server Version: 2.8.2\r\n")) {
        requested = true;
        socket.write("REFRESHX\r\n");
      }
      const start = data.indexOf("REFRESHX\r\n");
      if (requested && start >= 0 && data.length >= start + 10 + 1992)
        finish(parseSoldatStatus(data.subarray(start + 10, start + 10 + 1992)));
    });
  });
}

function requireTrial(port, ctx, expected) {
  if (!ctx?.testSpawn || ctx.managed || ctx.customerOwned || ctx.identityProfile || port !== expected)
    throw Error("Private catalog startup test only");
  return trialSlots(ctx);
}

function trialSlots(ctx) {
  const slots = ctx.settings?.maxPlayers ?? 6;
  if (!Number.isInteger(slots) || slots < 2 || slots > 12) throw Error("Invalid trial slot count");
  return slots;
}

function trialBots(ctx, slots) {
  const count = ctx.settings?.botTarget ?? 0;
  if (!Number.isInteger(count) || count < 0 || count >= slots)
    throw Error("Trial bots must leave room for a human");
  return count;
}

export function isolatedNetwork() {
  return Object.values(os.networkInterfaces()).flat().every(address => address.internal);
}

export const catalogTrialsEnabled = process.env.PLAYBOUND_CATALOG_STAGING === "1" &&
  process.platform === "linux" && process.getuid() !== 0 &&
  Boolean(process.env.GAME_HOST_GAMES_DIR) && isolatedNetwork();

// A separate process with disposable state exercises the real managed registry.
// Keep these ports away from single-room tests and do not enroll public rooms.
const managedPorts = new Map([
  ["srb2", 38480], ["dr-robotniks-ring-racers", 38484],
  ["urban-terror", 38488], ["cube-2-sauerbraten", 38492],
  ["unreal-tournament-2004", 38496],
  ["sven-co-op", 38504], ["zombie-panic-source", 38508],
  ["neverwinter-nights-enhanced-edition", 38512],
  ["cs2d", 38528], ["soldat", 38532], ["nazi-zombies-portable", 38536],
  ["dystopia", 38516], ["pirates-vikings-and-knights-ii", 38520], ["pre-fortress-2", 38524],
]);
export const managedTrialGames = Object.freeze([...managedPorts.keys()]);
const managedStride = slug => slug === "unreal-tournament-2004" ? 4 : 2;

export function managedTrialEnabled(slug) {
  const env = process.env;
  return catalogTrialsEnabled && managedPorts.has(slug) && env.PB_MANAGED_TRIAL === slug &&
    env.GAME_HOST_BIND_ADDRESS === "127.0.0.1" && env.GAME_HOST_PUBLIC_IP === "127.0.0.1" &&
    /^\/tmp\/pb-managed-[a-zA-Z0-9]+$/.test(env.HOME) &&
    env.GAME_HOST_STATE_DIR === env.HOME + "/state" &&
    env.GAME_HOST_MANAGED_LOG_DIR === env.HOME + "/logs" && isolatedNetwork();
}

export function managedTrialQuery(room) {
  const first = managedPorts.get(room.gameSlug);
  return managedTrialEnabled(room.gameSlug) && !room.customerOwned && !room.identityProfile &&
    typeof room.communityServerId === "string" && /^[a-f0-9]{24}$/.test(room.communityServerId) &&
    (room.port === first || room.port === first + managedStride(room.gameSlug));
}

function managedTrial(slug, base, launch, prepare, isolatedCwd = false) {
  const first = managedPorts.get(slug);
  const stride = managedStride(slug);
  function profile(port, ctx) {
    if (!ctx?.managed || ctx.testSpawn || ctx.mod || (ctx.editionSlug && ctx.editionSlug !== "official") ||
        !managedTrialQuery({ ...ctx, gameSlug: slug, port, communityServerId: ctx.partyId })) {
      throw Error("Isolated managed preflight only");
    }
    return path.join(process.env.HOME, slug, ctx.partyId);
  }
  return {
    ...base, portStart: first, portEnd: first + 2 * stride - 1, portSpan: stride, portStride: stride,
    startupTestBlocker: () => "Use the isolated managed preflight",
    prepareSpawn(port, ctx) {
      const dir = profile(port, ctx);
      const slots = trialSlots(ctx);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (fs.realpathSync(dir) !== dir) throw Error("Expected a private room directory");
      prepare?.(dir, port, slots, ctx);
    },
    cwd: (port, ctx) => isolatedCwd ? profile(port, ctx) : base.cwd(port, ctx),
    args: (port, ctx) => launch(trialSlots(ctx), ctx, port, profile(port, ctx)),
    spawnEnv: (port, ctx) => ({ ...base.spawnEnv(port, ctx), HOME: profile(port, ctx) }),
  };
}

// The UDP ping proves liveness but has no player count. Use CS2D's Lua
// hook for the count, in a disposable copy of the stock game.
// player(0,"table") includes bots. Never report a bot as an occupied
// human seat. https://www.cs2d.com/help.php?luacat=player&luacmd=player
const cs2dStatusHook = `function pb_check()
  local players, bots = 0, 0
  for _, id in ipairs(player(0,"table")) do
    if player(id,"bot") then bots = bots + 1 else players = players + 1 end
  end
  local f=io.open("pb-status.txt","w")
  if f then
    f:write(map("name"), " ", players, " ", bots, " ", game("sv_maxplayers"), " ", game("sv_lan"))
    f:close()
  end
end
addhook("second","pb_check")`;

export function readCs2dStatus(file) {
  try {
    const stat = fs.lstatSync(file);
    const age = Date.now() - stat.mtimeMs;
    if (!stat.isFile() || stat.size > 64 || age < 0 || age > 3000) return null;
    const match = /^de_dust2 (\d+) (\d+) (\d+) 1$/.exec(fs.readFileSync(file, "utf8"));
    if (!match) return null;
    const players = Number(match[1]), bots = Number(match[2]), maxPlayers = Number(match[3]);
    if (players + bots > maxPlayers || maxPlayers < 2 || maxPlayers > 32) return null;
    return { players, bots, maxPlayers };
  } catch { return null; }
}

// These engines read or write beside their executable. Resolve the copy from
// the validated room ID after preparation, never from another room's state.
function copiedTrial(gamesRoot,slug) {
  const soldat = slug === "soldat";
  const root = path.join(gamesRoot,slug);
  const folder = soldat ? path.join(root,"soldatserver2.8.2_1.7.1") : root;
  const binary = soldat ? "soldatserver" : "cs2d_dedicated";
  const first = soldat ? 28101 : 28190;
  const launch = (slots, _, port) => soldat ? ["-ip","127.0.0.1"] : ["-port",String(port),"-maxplayers",String(slots)];
  const base = trial(folder,binary,first,launch);
  if (soldat) base.rcon = "soldat";
  function prepare(dir,port,slots,ctx) {
    const bots = trialBots(ctx,slots);
    if (soldat && !/^[a-zA-Z0-9_-]{20,64}$/.test(ctx.rconPassword || "")) throw Error("Missing private Soldat console");
    if (fs.readdirSync(dir).length) throw Error("Expected an empty room directory");
    fs.cpSync(folder,dir,{recursive:true,filter:file=>!fs.lstatSync(file).isSymbolicLink()});
    fs.chmodSync(dir,0o700);
    if (soldat) writeSoldatConfig(dir,port,slots,bots,ctx);
    else writeCs2dConfig(dir,bots,ctx);
  }
  if (managedTrialEnabled(slug)) {
    const prepared = new WeakMap();
    const recipe = managedTrial(slug, base, launch, (dir, port, slots, ctx) => {
      prepare(dir, port, slots, ctx);
      prepared.set(ctx, path.join(dir, binary));
    }, true);
    recipe.resolveBinary = ([file],ctx) => {
      // The initial installation lookup uses the master. After preparation
      // the host must never fall back to it, even if a room file vanished.
      const copy = prepared.get(ctx);
      if (copy) {
        if (fs.lstatSync(copy, { throwIfNoEntry: false })?.isFile() && fs.realpathSync(copy) === copy) return copy;
        throw Error("Missing private server executable");
      }
      return fs.statSync(file,{throwIfNoEntry:false})?.isFile() ? file : null;
    };
    return recipe;
  }
  let dir;
  return {
    ...base,
    prepareSpawn(port,ctx) {
      const slots = requireTrial(port,ctx,first);
      if (dir) throw Error("Private test already running");
      trialBots(ctx,slots);
      dir = fs.mkdtempSync(path.join(gamesRoot,"." + slug + "-"));
      prepare(dir,port,slots,ctx);
    },
    cwd: () => dir,
    spawnEnv: () => ({ HOME: dir }),
    resolveBinary([file],ctx) {
      const target = ctx?.testSpawn && dir ? path.join(dir,binary) : file;
      return fs.statSync(target,{throwIfNoEntry:false})?.isFile() ? target : null;
    },
    cleanupTestConfig() {
      if (dir) fs.rmSync(dir,{recursive:true,force:true});
      dir = undefined;
    },
  };
}

function writeCs2dConfig(dir,bots,ctx) {
  const cfg = path.join(dir, "sys", "server.cfg");
  let settings = fs.readFileSync(cfg, "utf8");
  // bot_keepfreeslots is a switch, not a seat count. Native autofill
  // ignores bot_count, so use fixed teams for reproducible trial counts.
  for (const [key, value] of Object.entries({
    sv_lan: 1, sv_maptransfer: 0, bot_autofill: 0, bot_keepfreeslots: 1, bot_count: bots,
  })) {
    const field = new RegExp("^" + key + " .*", "gm");
    if (settings.match(field)?.length !== 1) throw Error("Unexpected CS2D configuration");
    settings = settings.replace(field, key + " " + value);
  }
  fs.writeFileSync(cfg, settings);
  fs.writeFileSync(path.join(dir, "sys", "lua", "server.lua"), cs2dStatusHook);
  ctx.cs2dReadout = path.join(dir, "pb-status.txt");
  fs.rmSync(ctx.cs2dReadout, {force:true});
}

function writeSoldatConfig(dir,port,slots,bots,ctx) {
  const config = path.join(dir, "soldat.ini");
  let text = fs.readFileSync(config, "utf8");
  for (const [key, value] of Object.entries({
    Port: port, Max_Players: slots, Admin_Password: ctx.rconPassword,
    Connection: "LAN", Lobby_Register: 0, ASE_Register: 0, Server_Name: "PlayBound Private",
    Random_Bots: 0, Random_Bots_1: Math.ceil(bots / 2), Random_Bots_2: Math.floor(bots / 2),
    Random_Bots_3: 0, Random_Bots_4: 0,
  })) {
    const field = new RegExp("^" + key + "=.*", "gm");
    if (text.match(field)?.length !== 1) throw Error("Unexpected Soldat configuration");
    text = text.replace(field, key + "=" + value);
  }
  fs.chmodSync(config, 0o600);
  fs.writeFileSync(config, text);
}

// The patched UT2004 server answers the native five-byte server browser
// request with a map, game mode and two little-endian player counts.
export function parseUT2004Info(packet, port) {
  if (!Buffer.isBuffer(packet) || packet.length < 35 || packet.readUInt32LE(0) !== 128 ||
      packet[4] !== 0 || packet.readUInt32LE(10) !== port) return null;
  let offset = 18;
  function readString() {
    const length = packet[offset++];
    if (!length || length > 127 || offset + length > packet.length || packet[offset + length - 1] !== 0)
      return null;
    const value = packet.toString("latin1", offset, offset + length - 1);
    offset += length;
    return value;
  }
  if (!readString() || readString() !== "DM-Rankin" || readString() !== "xDeathMatch" ||
      offset + 8 > packet.length) return null;
  const players = packet.readUInt32LE(offset), maxPlayers = packet.readUInt32LE(offset + 4);
  return maxPlayers < 1 || maxPlayers > 32 || players > maxPlayers ? null : {players, maxPlayers};
}

function ut2004Trial(gamesRoot) {
  const root = path.join(gamesRoot, "unreal-tournament-2004", "System");
  let dir;
  const launch = (slots, _, port, home = dir) => [
    "server", "DM-Rankin?game=XGame.xDeathMatch?MaxPlayers=" + slots + "?MinPlayers=0?bShouldAdvertise=False?bLanPlay=True",
    "-port=" + port, "-multihome=127.0.0.1", "-ini=" + path.join(home, "PB.ini"),
    "-unattended", "-log=" + path.join(home, "pb-trial.log"),
  ];
  function prepare(home, port, slots) {
    let config = fs.readFileSync(path.join(root, "Default.ini"), "utf8");
    for (const [key, value] of Object.entries({
      Port: port, QueryPort: port + 1, LANServerPort: port + 2, LANPort: port + 3,
      DoUplink: "False", MaxPlayers: slots, bNoBots: "True",
    })) {
      const pattern = new RegExp("^" + key + "=.*", "gm");
      if (config.match(pattern)?.length !== 1) throw Error("Unexpected UT2004 setting " + key);
      config = config.replace(pattern, key + "=" + value);
    }
    fs.writeFileSync(path.join(home, "PB.ini"), config, {flag: "wx", mode: 0o600});
  }
  const base = {
    ...trial(root, "UCC", 28650, launch),
    portEnd: 28653, portSpan: 4, portStride: 4,
    spawnEnv: () => ({ HOME: dir, LD_LIBRARY_PATH: root }),
  };
  if (managedTrialEnabled("unreal-tournament-2004")) {
    return managedTrial("unreal-tournament-2004", base, launch, prepare);
  }
  return {
    ...base,
    prepareSpawn(port, ctx) {
      const slots = requireTrial(port, ctx, 28650);
      if (dir) throw Error("UT2004 test already running");
      dir = fs.mkdtempSync(path.join(gamesRoot, ".ut2004-"));
      prepare(dir, port, slots);
    },
    cleanupTestConfig() {
      if (dir) fs.rmSync(dir, {recursive: true, force: true});
      dir = undefined;
    },
  };
}

// A private test module, never a customer's world. Read only an empty
// status table. Its rows can contain addresses and account identifiers.
export function parseNwnTrialStatus(text, port) {
  const status = text.replace(/\r/g, "");
  const server = /^Server Name: PlayBound\nMaximum Clients: (\d+)\nServer Port: (\d+)\nModule Name: DockerDemo\nModule Status: Running$/m.exec(status);
  if (!server || Number(server[2]) !== port || !/\bPublic Server: 0 *$/m.test(status)) return null;
  if (!/\nID +\| +Player Name +\| +IP Address +\| +Character Name +\| CD Key\(s\)\n-+(?:\+-+){4}\n\s*$/.test(status)) return null;
  const maxPlayers = Number(server[1]);
  return maxPlayers >= 2 && maxPlayers <= 12 ? {players: 0, maxPlayers} : null;
}

function nwnTrial(gamesRoot) {
  const slug = "neverwinter-nights-enhanced-edition";
  const root = path.join(gamesRoot, slug);
  let home;
  const launch = (slots, _, port, dir = home) => [
    "-userdirectory", dir, "-maxclients", String(slots), "-publicserver", "0",
    "-port", String(port), "-servername", "PlayBound", "-module", "DockerDemo", "-servervault", "1",
  ];
  function prepare(dir) {
    const mod = path.join(root, "fixtures", "DockerDemo.mod");
    if (!fs.lstatSync(mod).isFile() || createHash("sha256").update(fs.readFileSync(mod)).digest("hex") !==
        "fef5d9341895fdc2711af81ea445b7e30db51e8483f9f62cd3121d409e643175")
      throw Error("Unexpected NWN test module");
    fs.mkdirSync(path.join(dir, "modules"));
    fs.copyFileSync(mod, path.join(dir, "modules", "DockerDemo.mod"), fs.constants.COPYFILE_EXCL);
  }
  const base = {
    ...trial(path.join(root, "bin/linux-x86"), "nwserver-linux", 28640, launch),
    spawnEnv: () => ({ HOME: home }),
    shutdownCommand: "quit\n",
  };
  if (managedTrialEnabled(slug)) return managedTrial(slug, { ...base, stdin: () => "" }, launch, prepare);
  return {
    ...base,
    prepareSpawn(port, ctx) {
      requireTrial(port, ctx, 28640);
      if (home) throw Error("NWN trial already running");
      home = fs.mkdtempSync(path.join(gamesRoot, ".nwn-"));
      prepare(home);
    },
    cleanupTestConfig() {
      if (home) fs.rmSync(home, {recursive: true, force: true});
      home = undefined;
    },
  };
}

// The Nova-Life plug-in reports both the game configuration and the
// networking layer's limit. A server.json value alone is not a live count.
export function readNovaTrial(file, port) {
  try {
    const stat = fs.lstatSync(file);
    const age = Date.now() - stat.mtimeMs;
    if (!stat.isFile() || stat.size > 48 || age < 0 || age > 2600) return null;
    const report = /^(\d+) (\d+) (\d+) (\d+)$/.exec(fs.readFileSync(file, "utf8"));
    if (!report) return null;
    const [, players, maxPlayers, connections, reportedPort] = report.map(Number);
    if (reportedPort !== port || maxPlayers !== connections || maxPlayers < 2 ||
        maxPlayers > 12 || players > maxPlayers) return null;
    return { players, maxPlayers };
  } catch { return null; }
}

function novaTrial(gamesRoot) {
  const root = path.join(gamesRoot, "nova-life-amboise");
  let home;
  return {
    ...trial(root, "nova-life.x86_64", 28690, () => [
      "-startServer", path.basename(home), "-batchmode", "-nographics", "-logFile", path.join(home, "test.log"),
    ]),
    portEnd: 28693, portSpan: 4, portStride: 4,
    prepareSpawn(port, ctx) {
      const serverSlot = requireTrial(port, ctx, 28690);
      if (home) throw Error("Nova-Life trial already running");
      const servers = path.join(root, "Servers");
      fs.mkdirSync(servers, {recursive:true});
      if (!fs.lstatSync(servers).isDirectory()) throw Error("Expected a local Servers directory");
      home = fs.mkdtempSync(path.join(servers, "PlayBoundTrial"));
      ctx.novaReadout = path.join(home, "nova-slots.txt");
      fs.mkdirSync(path.join(home, "Config"));
      fs.mkdirSync(path.join(home, "Plugins"));
      fs.copyFileSync(path.join(root, "fixtures", "PlayBoundTrial.dll"),
        path.join(home, "Plugins", "PlayBoundTrial.dll"), fs.constants.COPYFILE_EXCL);
      fs.writeFileSync(path.join(home, "Config", "server.json"), JSON.stringify({
        serverName: "PlayBoundTrial", serverSlot, serverPort:port, queryPort:port+2, steamPort:port+3,
        isPublicServer:false, isWhitelisted:true, useWhitelistProtection:true,
      }), {flag:"wx", mode:0o600});
      fs.mkdirSync(path.join(home, ".steam/sdk64"), {recursive:true});
      fs.symlinkSync(path.join(root, "linux64/steamclient.so"), path.join(home, ".steam/sdk64/steamclient.so"));
    },
    spawnEnv: () => ({
      HOME:home, XDG_RUNTIME_DIR:home, LD_LIBRARY_PATH:root + ":" + path.join(root, "linux64"), PB_NOVA_TRIAL:"1",
    }),
    cleanupTestConfig() {
      if (home) fs.rmSync(home, {recursive: true, force:true});
      home = undefined;
    },
  };
}

function trial(root, relative, port, launch, paired = false) {
  return {
    privateTrial: true, portStart: port, portEnd: port + (paired ? 3 : 1), portSpan: 2, portStride: 2,
    protocol: "both", binaries: [path.join(root, relative)], cwd: () => root,
    startupReadyTimeoutMs: 60000,
    readinessRequirement: "return the expected capacity from a private server query",
    startupTestOptions: () => ({ settings: { maxPlayers: 6 } }),
    startupTestBlocker: () => isolatedNetwork() ? null : "Run this test inside a private network namespace",
    spawnEnv: () => ({ HOME: root }),
    args(requested, ctx) {
      const slots = requireTrial(requested, ctx, paired && requested === port + 2 ? port + 2 : port);
      if (!isolatedNetwork()) throw Error("Private network namespace required");
      return launch(slots, ctx, requested);
    },
    async waitReady(room, child, timeout, query) {
      const until = Date.now() + timeout;
      while (child.exitCode === null && !child.signalCode && Date.now() < until) {
        await sleep(500);
        const count = await query(room);
        if (count?.players === 0 && count.maxPlayers === (room.settings?.maxPlayers ?? 6) &&
            (room.settings?.botTarget == null || count.bots === room.settings.botTarget)) return true;
      }
      return false;
    },
  };
}

export function catalogTrials(gamesRoot, { pair = null } = {}) {
  const cube = path.join(gamesRoot, "cube-2-sauerbraten");
  const urban = path.join(gamesRoot, "urban-terror", "UrbanTerror43");
  const srb = path.join(gamesRoot, "srb2");
  const ring = path.join(gamesRoot, "dr-robotniks-ring-racers");
  const cubeCfg = path.join(cube, "server-init.cfg");
  function cubeConfig(dir, port, slots) {
    fs.writeFileSync(path.join(dir, "server-init.cfg"), [
      "updatemaster 0", "serverip 127.0.0.1", "serverport " + port,
      'serverdesc "PlayBound private"', "maxclients " + slots, "serverbotlimit 0", "",
    ].join("\n"), { flag: "wx", mode: 0o600 });
  }
  function paired(slug, root, binary, port, launch) {
    const bundledRuntime = slug === "srb2" || slug === "dr-robotniks-ring-racers";
    const base = trial(root, binary, port, launch, bundledRuntime && pair === slug);
    if (bundledRuntime) {
      base.spawnEnv = () => ({ HOME: root, LD_LIBRARY_PATH: path.join(root, "runtime") });
    }
    return managedTrialEnabled(slug) ? managedTrial(slug, base, launch) : base;
  }
  const cubeBase = trial(cube, "usr/lib/cube2/cube2_server", 28853, () => []);
  let generatedCubeConfig = false;
  return {
    ...Object.fromEntries([...consoleTrials].map(([slug, spec]) => [slug, consoleTrial(gamesRoot, slug, spec)])),
    ...Object.fromEntries([...idTechTrials].map(([slug, spec]) => [slug, idTechTrial(path.join(gamesRoot, slug), spec)])),
    cs2d: copiedTrial(gamesRoot,"cs2d"),
    // The current Linux nightly uses Vril, not the older FTE server.
    // Capacity is the argument to -dedicated. +maxclients is ignored.
    "nazi-zombies-portable": {
      ...paired("nazi-zombies-portable", path.join(gamesRoot, "nazi-zombies-portable"), "nzportable64", 28622, (slots, _, port) => {
        if (slots > 4) throw Error("Invalid trial slot count");
        return ["-dedicated", String(slots), "-port", String(port), "+hostname", "PBTest", "+map", "ndu"];
      }),
      startupTestOptions: () => ({ settings: { maxPlayers: 4 } }),
    },
    "nova-life-amboise": novaTrial(gamesRoot),
    "neverwinter-nights-enhanced-edition": nwnTrial(gamesRoot),
    "unreal-tournament-2004": ut2004Trial(gamesRoot),
    "urban-terror": paired("urban-terror", urban, "Quake3-UrT-Ded.x86_64", 28240, (slots, _, port, dir) => [
      "+set", "fs_basepath", urban, "+set", "fs_homepath", dir ?? path.join(urban, ".pb-home"),
      "+set", "net_ip", "127.0.0.1", "+set", "net_port", String(port),
      "+set", "dedicated", "1", "+set", "sv_maxclients", String(slots),
      "+set", "g_gametype", "3", "+map", "ut4_casa",
    ]),
    "cube-2-sauerbraten": managedTrialEnabled("cube-2-sauerbraten")
      ? managedTrial("cube-2-sauerbraten", cubeBase, () => [], cubeConfig, true)
      : {
      ...cubeBase,
      prepareSpawn(port, ctx) {
        const slots = requireTrial(port, ctx, 28853);
        cubeConfig(cube, port, slots);
        generatedCubeConfig = true;
      },
      cleanupTestConfig() {
        if (generatedCubeConfig) fs.rmSync(cubeCfg, { force: true });
        generatedCubeConfig = false;
      },
    },
    srb2: paired("srb2", srb, "lsdlsrb2", 28224, (slots, _, port) => [
        "-dedicated", "-nofork", "-port", String(port), "-bindaddr", "127.0.0.1", "-noaudio",
        "+advertise", "0", "+maxplayers", String(slots), "+map", "map01",
      ]),
    "dr-robotniks-ring-racers": paired("dr-robotniks-ring-racers", ring, "ringracers", 28226, (slots, _, port) => [
        "-dedicated", "-nofork", "-port", String(port), "-bindaddr", "127.0.0.1", "-noaudio",
        "+advertise", "0", "+maxconnections", String(slots), "+maxplayers", String(slots),
        "+map", "RR_ROBOTNIKCOASTER",
      ]),
    soldat: copiedTrial(gamesRoot,"soldat"),
  };
}
