/**
 * Free games that PlayBound runs for parties. Rentals run through
 * partyRentals.js and are refused here. Keep this file self-contained: the live host
 * carries its own revision of the larger agent files.
 */
import dgram from "node:dgram";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { queryA2sOccupancy } from "./a2sQuery.js";
import { sendSourceRcon } from "./rcon.js";

const SECRET = /^[a-zA-Z0-9_-]{20,64}$/;

/** first/last/stride match network/room-ports.json. cap is the most seats a party can have. */
export const PARTY_GAMES = Object.freeze({
  "sven-co-op": { first: 29100, last: 29109, cap: 32 },
  dystopia: { first: 29110, last: 29119, cap: 32 },
  "zombie-panic-source": { first: 29120, last: 29129, cap: 24 },
  "pirates-vikings-and-knights-ii": { first: 29130, last: 29139, cap: 24 },
  "pre-fortress-2": { first: 29140, last: 29149, cap: 24 },
  cs2d: { first: 29150, last: 29159, cap: 32 },
  "nazi-zombies-portable": { first: 29160, last: 29169, cap: 4 },
  // Soldat also opens a file listener ten ports above the game.
  soldat: { first: 29180, last: 29189, cap: 32 },
  "unreal-tournament-2004": { first: 29200, last: 29239, stride: 4, cap: 32 },
  "urban-terror": { first: 29240, last: 29249, cap: 32 },
  "cube-2-sauerbraten": { first: 29250, last: 29269, stride: 2, cap: 32 },
  srb2: { first: 29270, last: 29279, cap: 32 },
  "dr-robotniks-ring-racers": { first: 29280, last: 29289, cap: 15 },
  puck: { first: 29170, last: 29179, cap: 12, protocol: "both" },
  // Game, Steam query and a private console.
  "operation-harsh-doorstop": { first: 29290, last: 29319, stride: 3, cap: 16 },
  // The game also answers status requests on TCP. The second port is for Steam, which party rooms leave off.
  "mount-and-blade-warband": { first: 29320, last: 29339, stride: 2, cap: 32, protocol: "both" },
});
/** Maps a host can pick, with the starting map first. The rented rooms and the website read the same file. */
export const partyMaps = createRequire(import.meta.url)("./partyMaps.json");
export const partyDefaultSettings = Object.fromEntries(Object.entries(PARTY_GAMES).map(([slug, game]) =>
  [slug, { maxPlayers: Math.min(16, game.cap), ...(partyMaps[slug] ? { map: partyMaps[slug][0], mp_timelimit: 0 } : {}) }]));
export const partySettingTypes = Object.fromEntries(Object.keys(PARTY_GAMES).map(slug => [slug, {
  maxPlayers: "number", ...(partyMaps[slug] ? { map: "string", mp_timelimit: "number" } : {}) }]));
export const isPartyGame = slug => Object.hasOwn(PARTY_GAMES, slug);

const sourceGames = {
  "sven-co-op": { game: "svencoop", binary: "svends_i686", map: "svencoop1", gold: true },
  dystopia: { game: "dystopia", binary: "bin/linux32/srcds", map: "dys_broadcast" },
  "zombie-panic-source": { game: "zps", binary: "srcds_linux", map: "zps_asylum" },
  "pirates-vikings-and-knights-ii": { game: "pvkii", binary: "srcds_linux32", map: "bt_island",
    libs: [".", "bin", "bin/sniper-runtime/usr/lib/i386-linux-gnu", "bin/sniper-runtime/usr/lib32",
      "bin/steam", "bin/scout-runtime/usr/lib/i386-linux-gnu", "bin/scout-runtime/usr/lib32"] },
  "pre-fortress-2": { game: "pf2", binary: "srcds_linux", map: "ctf_2fort",
    libs: ["runtime/sdk2013", "runtime", "pf2/bin", ".", "bin/linux32", "bin"] },
};

export function partySlots(slug, ctx) {
  const wanted = Number(ctx?.settings?.maxPlayers ?? 16);
  return Math.max(2, Math.min(PARTY_GAMES[slug].cap, Number.isInteger(wanted) ? wanted : 16));
}

const sourceMap = (slug, ctx) => partyMaps[slug]?.includes(ctx?.settings?.map) ? ctx.settings.map : sourceGames[slug].map;
const timeLimit = ctx => {
  const minutes = ctx?.settings?.mp_timelimit;
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= 600 ? minutes : 0;
};

/** One line, safe inside a quoted console value or an ini file. */
const roomName = ctx => String(ctx.name || "PlayBound").replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, 30) || "PlayBound";

function setKeys(text, values, line) {
  for (const [key, value] of Object.entries(values)) {
    const field = new RegExp("^" + key + line + ".*", "gm");
    if (text.match(field)?.length !== 1) throw Error("Unexpected server configuration: " + key);
    text = text.replace(field, () => key + (line === "=" ? "=" : " ") + value);
  }
  return text;
}

function linkFiles(from, to, skip) {
  for (const item of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip.includes(item.name) || item.name.startsWith(".") || /\.(?:cfg|log|vdf)$/i.test(item.name)) continue;
    if (item.isDirectory() || item.isFile() || item.isSymbolicLink()) fs.symlinkSync(path.join(from, item.name), path.join(to, item.name));
  }
}

function sourceRecipe(gamesRoot, slug, folder) {
  const spec = sourceGames[slug];
  const root = path.join(gamesRoot, slug), assets = path.join(root, spec.game);
  const libs = spec.libs ?? [".", "bin/linux32", "bin_linux_extra", "bin", spec.game + "/bin", "runtime"];
  return {
    binary: path.join(root, spec.binary),
    rcon: spec.gold ? undefined : "source",
    timeout: 90_000,
    cwd: folder,
    env: () => ({ LD_LIBRARY_PATH: libs.map(dir => path.join(root, dir)).join(":") }),
    // Rooms share the read-only assets. Config, logs and the console password stay in the room.
    prepare(home, port, slots, ctx) {
      if (!fs.statSync(path.join(assets, "maps", sourceMap(slug, ctx) + ".bsp")).isFile()) throw Error("Missing map " + sourceMap(slug, ctx));
      const mod = path.join(home, spec.game), cfg = path.join(mod, "cfg");
      fs.mkdirSync(path.join(mod, "logs"), { recursive: true, mode: 0o700 });
      linkFiles(root, home, [spec.game, "Steam", "steamapps"]);
      linkFiles(assets, mod, ["cfg", "logs", "downloads", "downloadlists"]);
      const steam = ["bin/steamclient.so", "steamclient.so", "runtime/steamclient.so", "linux32/steamclient.so", "bin/linux32/steamclient.so", ".steam/sdk32/steamclient.so"]
        .map(file => path.join(root, file)).find(file => fs.existsSync(file));
      if (steam) {
        fs.mkdirSync(path.join(home, ".steam/sdk32"), { recursive: true });
        fs.symlinkSync(steam, path.join(home, ".steam/sdk32/steamclient.so"));
      }
      if (spec.gold) return;
      if (!SECRET.test(ctx.rconPassword || "")) throw Error("Missing private console");
      fs.mkdirSync(cfg, { mode: 0o700 });
      for (const name of ["valve.rc", "config_default.cfg"]) {
        const file = path.join(assets, "cfg", name);
        if (fs.existsSync(file)) fs.copyFileSync(file, path.join(cfg, name));
      }
      fs.writeFileSync(path.join(cfg, "playbound.cfg"),
        `hostname "${roomName(ctx)}"\nsv_lan 0\nrcon_password "${ctx.rconPassword}"\n${partyMaps[slug] ? `mp_timelimit ${timeLimit(ctx)}\n` : ""}`, { mode: 0o600 });
    },
    args: (home, port, slots, ctx) => [
      "-console", "-game", spec.gold ? spec.game : path.join(home, spec.game),
      "-ip", "0.0.0.0", "-port", String(port), "-nohltv",
      // Each Source process also binds a client port. Keep it clear of other games.
      ...(spec.gold ? ["+hostname", roomName(ctx).replaceAll(" ", "_")] : ["-strictportbind", "+clientport", String(port + 1000), "+servercfgfile", "playbound.cfg"]),
      "+sv_lan", "0", "-maxplayers", String(slots), "+maxplayers", String(slots), "+map", sourceMap(slug, ctx),
    ],
  };
}

// CS2D's UDP echo carries no count. Its stock Lua hook writes one each second,
// and player(0,"table") includes bots, so count them separately.
const CS2D_HOOK = `function pb_check()
  local players, bots = 0, 0
  for _, id in ipairs(player(0,"table")) do
    if player(id,"bot") then bots = bots + 1 else players = players + 1 end
  end
  local f=io.open("pb-status.txt","w")
  if f then
    f:write(players, " ", bots, " ", game("sv_maxplayers"))
    f:close()
  end
end
addhook("second","pb_check")
`;

// These engines read and write beside their program, so each room runs a copy.
const copied = {
  cs2d: {
    dir: "cs2d", program: "cs2d_dedicated",
    args: (home, port, slots) => ["-port", String(port), "-maxplayers", String(slots)],
    configure(home, port, slots, ctx) {
      const file = path.join(home, "sys", "server.cfg");
      fs.writeFileSync(file, setKeys(fs.readFileSync(file, "utf8"), {
        sv_name: `"${roomName(ctx)}"`, sv_lan: 0, sv_maptransfer: 0, bot_autofill: 0, bot_keepfreeslots: 1, bot_count: 0,
      }, " "));
      fs.writeFileSync(path.join(home, "sys", "lua", "server.lua"), CS2D_HOOK);
      fs.rmSync(path.join(home, "pb-status.txt"), { force: true });
    },
  },
  soldat: {
    // The console is a TCP listener on every address. Only UDP gets a public lease.
    dir: "soldat/soldatserver2.8.2_1.7.1", program: "soldatserver", rcon: "soldat",
    args: () => [],
    configure(home, port, slots, ctx) {
      if (!SECRET.test(ctx.rconPassword || "")) throw Error("Missing private console");
      const file = path.join(home, "soldat.ini");
      fs.chmodSync(file, 0o600);
      fs.writeFileSync(file, setKeys(fs.readFileSync(file, "utf8"), {
        Port: port, Max_Players: slots, Admin_Password: ctx.rconPassword, Connection: "Internet",
        Lobby_Register: 0, ASE_Register: 0, Server_Name: roomName(ctx),
        Random_Bots: 0, Random_Bots_1: 0, Random_Bots_2: 0, Random_Bots_3: 0, Random_Bots_4: 0,
      }, "="));
    },
  },
};

function copiedRecipe(gamesRoot, slug, folder) {
  const spec = copied[slug], root = path.join(gamesRoot, spec.dir);
  return {
    binary: path.join(root, spec.program), ownProgram: spec.program, rcon: spec.rcon, cwd: folder,
    prepare(home, port, slots, ctx) {
      fs.cpSync(root, home, { recursive: true, filter: file => !fs.lstatSync(file).isSymbolicLink() });
      spec.configure(home, port, slots, ctx);
    },
    args: spec.args,
  };
}

/** Unreal and Steam write beside the program, so a room links the assets and copies the binaries. */
function harshDoorstopRecipe(root, folder) {
  const program = "HarshDoorstop/Binaries/Linux/HarshDoorstopServer-Linux-Shipping";
  return {
    binary: path.join(root, program), ownProgram: program, rcon: "harsh-doorstop", timeout: 120_000, cwd: folder,
    prepare(home, port, slots, ctx) {
      if (!SECRET.test(ctx.rconPassword || "")) throw Error("Missing private console");
      const config = path.join(home, "HarshDoorstop/Saved/Config/LinuxServer");
      fs.mkdirSync(config, { recursive: true, mode: 0o700 });
      fs.mkdirSync(path.join(home, ".steam/sdk64"), { recursive: true });
      fs.symlinkSync(path.join(root, "Engine/Binaries/ThirdParty/Steamworks/Steamv157/x86_64-unknown-linux-gnu/steamclient.so"),
        path.join(home, ".steam/sdk64/steamclient.so"));
      fs.symlinkSync(path.join(root, "Engine"), path.join(home, "Engine"));
      fs.symlinkSync(path.join(root, "HarshDoorstop/Content"), path.join(home, "HarshDoorstop/Content"));
      fs.cpSync(path.join(root, "HarshDoorstop/Binaries"), path.join(home, "HarshDoorstop/Binaries"), { recursive: true });
      // The console port has no public lease.
      fs.writeFileSync(path.join(config, "Game.ini"), [
        "[/script/rcon.rconserversystem]", "bEnabled=True", "ListenPort=" + (port + 2), "Password=" + ctx.rconPassword,
        "MaxActiveConnections=4", "MaxAuthAttempts=3", "",
      ].join("\n"), { mode: 0o600 });
    },
    args: (home, port, slots, ctx) => [
      // Without bIsLanMatch the game port exists only inside Steam's network, and nobody can join by address.
      "HarshDoorstop", `Argonne?MaxPlayers=${slots}?bIsLanMatch=True?bShouldAdvertise=False`, "-Port=" + port, "-QueryPort=" + (port + 1),
      "-SteamServerName=" + roomName(ctx).replaceAll(" ", "_"), "-log", "-stdout", "-unattended", "-NoSound",
    ],
  };
}

function puckRecipe(root, folder) {
  return {
    binary: path.join(root, "Puck"), ownProgram: "Puck", timeout: 90_000, cwd: folder,
    env: home => ({ LD_LIBRARY_PATH: [home, path.join(home, "Puck_Data/Plugins/AnyCPU")].join(":") }),
    prepare(home, port, slots, ctx) {
      for (const name of fs.readdirSync(root)) {
        if (!/^(?:Puck|Puck_Data|steam_appid\.txt|.+\.so(?:\.0)?)$/.test(name)) continue;
        fs.cpSync(path.join(root, name), path.join(home, name), { recursive: true });
      }
      fs.writeFileSync(path.join(home, "server_config.json"), JSON.stringify({
        port, name: roomName(ctx), maxPlayers: slots, password: "", tickRate: 200, isPublic: false,
        useVoip: false, useWhitelist: false, mods: [], gameMode: "public", level: "default", approvalTimeout: 8,
      }), { mode: 0o600 });
    },
    args: home => ["-batchmode", "-nographics", "-logFile", path.join(home, "puck.log")],
  };
}

const WARBAND = fileURLToPath(new URL("./warbandRoom.py", import.meta.url));

/** TaleWorlds ships a Windows server only. Its bootstrap gives each room a private copy and Wine prefix. */
function warbandRecipe(root, folder) {
  const engine = path.join(root, "mb_warband_dedicated_1174/Mount&Blade Warband Dedicated");
  return {
    binary: path.join(engine, "mb_warband_dedicated.exe"), launcher: "/usr/bin/python3", timeout: 180_000, cwd: folder,
    // A Wine prefix is slow to make, so the next room on this port reuses it.
    keepHome: true,
    args: (home, port, slots, ctx) => ["-I", WARBAND, engine, path.join(home, "runtime"), String(port),
      JSON.stringify({ name: roomName(ctx), maxPlayers: slots })],
    // Wine closes all its helpers on SIGINT. SIGTERM leaves some behind.
    recipe: { shutdownSignal: "SIGINT", shutdownSignalGraceMs: 10_000 },
  };
}

function engineRecipe(gamesRoot, slug, folder) {
  const root = path.join(gamesRoot, slug);
  if (slug === "operation-harsh-doorstop") return harshDoorstopRecipe(root, folder);
  if (slug === "puck") return puckRecipe(root, folder);
  if (slug === "mount-and-blade-warband") return warbandRecipe(root, folder);
  const sonic = { binary: path.join(root, slug === "srb2" ? "lsdlsrb2" : "ringracers"), cwd: () => root,
    env: () => ({ LD_LIBRARY_PATH: path.join(root, "runtime") }) };
  const flags = port => ["-dedicated", "-nofork", "-port", String(port), "-noaudio", "+advertise", "0"];
  if (slug === "srb2") return { ...sonic,
    args: (home, port, slots, ctx) => ["-home", home, ...flags(port), "+maxplayers", String(slots), "+servername", roomName(ctx), "+map", "map01"] };
  if (slug === "dr-robotniks-ring-racers") return { ...sonic,
    args: (home, port, slots, ctx) => ["-home", home, ...flags(port), "+maxconnections", String(slots), "+maxplayers", String(slots),
      "+servername", roomName(ctx), "+map", "RR_ROBOTNIKCOASTER"] };
  if (slug === "nazi-zombies-portable") return {
    binary: path.join(root, "nzportable64"), cwd: () => root,
    // Capacity is the number after -dedicated. +maxclients is ignored.
    args: (home, port, slots, ctx) => ["-dedicated", String(slots), "-port", String(port), "+hostname", roomName(ctx).replaceAll(" ", "_").slice(0, 15), "+map", "ndu"],
  };
  if (slug === "urban-terror") {
    const base = path.join(root, "UrbanTerror43");
    return { binary: path.join(base, "Quake3-UrT-Ded.x86_64"), cwd: () => base,
      args: (home, port, slots, ctx) => Object.entries({
        fs_basepath: base, fs_homepath: home, net_ip: "0.0.0.0", net_port: port, dedicated: 1,
        sv_maxclients: slots, sv_hostname: roomName(ctx), sv_allowDownload: 0, g_gametype: 3,
      }).flatMap(([key, value]) => ["+set", key, String(value)]).concat("+map", "ut4_casa") };
  }
  if (slug === "cube-2-sauerbraten") return {
    binary: path.join(root, "usr/lib/cube2/cube2_server"), cwd: folder,
    prepare(home, port, slots, ctx) {
      fs.writeFileSync(path.join(home, "server-init.cfg"), [
        "updatemaster 0", "serverport " + port, `serverdesc "${roomName(ctx)}"`, "maxclients " + slots, "",
      ].join("\n"), { mode: 0o600 });
    },
    args: () => [],
  };
  const system = path.join(root, "System");
  return {
    binary: path.join(system, "UCC"), cwd: () => system, timeout: 90_000, env: () => ({ LD_LIBRARY_PATH: system }),
    prepare(home, port, slots, ctx) {
      fs.writeFileSync(path.join(home, "PB.ini"), setKeys(fs.readFileSync(path.join(system, "Default.ini"), "utf8"), {
        Port: port, QueryPort: port + 1, LANServerPort: port + 2, LANPort: port + 3,
        DoUplink: "False", MaxPlayers: slots, bNoBots: "True", ServerName: roomName(ctx),
      }, "="), { mode: 0o600 });
    },
    args: (home, port, slots) => [
      "server", `DM-Rankin?game=XGame.xDeathMatch?MaxPlayers=${slots}?MinPlayers=0?bShouldAdvertise=False`,
      "-port=" + port, "-ini=" + path.join(home, "PB.ini"), "-unattended", "-log=" + path.join(home, "server.log"),
    ],
  };
}

const roomFolder = (home, slug, port) => path.join(home, "party-games", slug, String(port));
const hostHome = () => process.env.HOME || "/var/lib/playbound-host";

export function partyGameRecipes({ gamesRoot, home = hostHome() }) {
  return Object.fromEntries(Object.entries(PARTY_GAMES).map(([slug, { first, last, stride = 1, protocol = "udp" }]) => {
    const folder = port => roomFolder(home, slug, port);
    const spec = sourceGames[slug] ? sourceRecipe(gamesRoot, slug, folder)
      : copied[slug] ? copiedRecipe(gamesRoot, slug, folder) : engineRecipe(gamesRoot, slug, folder);
    const prepared = new WeakMap();
    const shared = ctx => {
      if (ctx?.customerOwned || ctx?.identityProfile) throw Error("Party hosting only");
    };
    return [slug, {
      portStart: first, portEnd: last, portSpan: stride, portStride: stride, protocol,
      binaries: [spec.binary], ...(spec.rcon ? { rcon: spec.rcon } : {}),
      resolveBinary([file], ctx) {
        const program = (ctx && prepared.get(ctx)) || file;
        return fs.statSync(program, { throwIfNoEntry: false })?.isFile() ? spec.launcher ?? program : null;
      },
      async prepareSpawn(port, ctx) {
        shared(ctx);
        const dir = folder(port);
        // Nothing here outlives a party. The port lease keeps two rooms apart.
        if (!spec.keepHome) fs.rmSync(dir, { recursive: true, force: true });
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        spec.prepare?.(dir, port, partySlots(slug, ctx), ctx);
        if (spec.ownProgram) prepared.set(ctx, path.join(dir, spec.ownProgram));
      },
      cwd: port => spec.cwd(port),
      args(port, ctx) {
        shared(ctx);
        return spec.args(folder(port), port, partySlots(slug, ctx), ctx);
      },
      spawnEnv: port => ({ HOME: folder(port), ...spec.env?.(folder(port)) }),
      startupReadyTimeoutMs: spec.timeout ?? 60_000,
      async waitReady(room, child, timeout, query) {
        const until = Date.now() + timeout;
        while (child.exitCode == null && !child.signalCode && Date.now() < until) {
          const count = await query(room);
          if (child.exitCode != null || child.signalCode) return false;
          if (count?.maxPlayers === partySlots(slug, room)) return true;
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        return false;
      },
      readinessRequirement: "answer a player count query with the requested seats",
      shutdownSignalGraceMs: 5000, ...spec.recipe,
    }];
  }));
}

/** One datagram to this host and the first reply that the parser accepts. */
function ask(port, payload, parse) {
  return new Promise(resolve => {
    const socket = dgram.createSocket("udp4");
    let timer;
    const finish = value => {
      if (!timer) return;
      clearTimeout(timer);
      timer = undefined;
      socket.close();
      resolve(value);
    };
    timer = setTimeout(() => finish(null), 2500);
    socket.on("error", () => finish(null));
    socket.on("message", (packet, peer) => {
      if (peer.address !== "127.0.0.1" || peer.port !== port) return;
      let result = null;
      try { result = parse(packet); } catch { /* Not a complete reply. */ }
      if (result && Number.isInteger(result.players) && result.players >= 0 && result.maxPlayers > 0 &&
          result.players + (result.bots || 0) <= result.maxPlayers) finish(result);
    });
    socket.send(payload, port, "127.0.0.1", error => { if (error) finish(null); });
  });
}

/** One TCP request to this host. Resolves with the first reply so far that the parser accepts. */
function askTcp(port, payload, parse) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    let data = "";
    const finish = result => { clearTimeout(timer); socket.destroy(); resolve(result); };
    const timer = setTimeout(() => finish(null), 2500);
    socket.setEncoding("utf8");
    socket.once("error", () => finish(null));
    socket.once("end", () => finish(null));
    socket.once("connect", () => socket.write(payload));
    socket.on("data", chunk => {
      data += chunk;
      if (data.length > 16384) return finish(null);
      const result = parse(data);
      if (result) finish(result);
    });
  });
}

const sane = ({ players, maxPlayers }) => Number.isInteger(players) && players >= 0 && Number.isInteger(maxPlayers) &&
  maxPlayers > 0 && players <= maxPlayers ? { players, maxPlayers } : null;

/** Puck's reply to the server browser. The engine adds no line end, so wait until the object is whole. */
export function parsePuck(text) {
  try { return sane(JSON.parse(text)); } catch { return null; }
}

/** Warband answers a web request with bare XML. */
export function parseWarband(text) {
  if (!text.startsWith("<ServerStats>") || !text.trimEnd().endsWith("</ServerStats>")) return null;
  const field = name => {
    const found = [...text.matchAll(new RegExp(`^<${name}>(\\d+)</${name}>\\r?$`, "gm"))];
    return found.length === 1 ? Number(found[0][1]) : null;
  };
  return sane({ players: field("NumberOfActivePlayers"), maxPlayers: field("MaxNumberOfPlayers") });
}

/** Source consoles disagree on the wording of the players line, and ZPS answers only the separate commands. */
export function parseSourceConsole(text) {
  let match = /^players\s*:\s*(\d+)\s+humans?,\s*(\d+)\s+bots?\s+\((\d+)(?:\/\d+)? max\)/im.exec(text);
  if (match) return { players: +match[1], bots: +match[2], maxPlayers: +match[3] };
  match = /^players\s*:\s*(\d+)(?: active)?\s+\((\d+) max\)/im.exec(text);
  return match ? { players: +match[1], maxPlayers: +match[2] } : null;
}

async function querySource(room) {
  for (const host of new Set([room.host, "127.0.0.1"])) {
    if (!host) continue;
    const reply = await queryA2sOccupancy(room.port, { anyApp: true, host });
    if (reply) return reply;
  }
  if (!room.rconPassword) return null;
  const run = command => sendSourceRcon({ port: room.port, password: room.rconPassword, command });
  try {
    const status = parseSourceConsole(await run("status"));
    if (status) return status;
    const players = /^(\d+) users?\s*$/m.exec(await run("users"))?.[1];
    const limit = /^"maxplayers" is "(\d+)"/m.exec(await run("maxplayers"))?.[1];
    return players && limit ? { players: +players, maxPlayers: +limit } : null;
  } catch { return null; }
}

/** Harsh Doorstop's console. Spectators are people too, and whether the human count includes them is not documented. */
export function parseHarshDoorstop(status, limit) {
  const counts = [...status.matchAll(/^(\d+) Human Players, (\d+) Bots, (\d+) Spectators\r?$/gm)];
  const caps = [...limit.matchAll(/^\d+\) HDGameSession \S+\.MaxPlayers = (\d+)\r?$/gm)];
  if (counts.length !== 1 || caps.length !== 1) return null;
  const [humans, bots, spectators] = counts[0].slice(1).map(Number);
  return { players: Math.max(humans, spectators), bots, maxPlayers: Number(caps[0][1]) };
}

async function queryHarshDoorstop(room) {
  if (!SECRET.test(room.rconPassword || "")) return null;
  const run = command => sendSourceRcon({ port: room.port + 2, password: room.rconPassword, command, requireReply: true, timeoutMs: 6000 });
  try {
    return parseHarshDoorstop(await run("status"), await run("getall GameSession MaxPlayers"));
  } catch { return null; }
}

export function parseUT2004(packet, port) {
  if (packet.readUInt32LE(0) !== 128 || packet[4] !== 0 || packet.readUInt32LE(10) !== port) return null;
  let offset = 18;
  for (let i = 0; i < 3; i++) offset += 1 + packet[offset]; // name, map, mode
  return { players: packet.readUInt32LE(offset), maxPlayers: packet.readUInt32LE(offset + 4) };
}

// NetQuake's server info reply. The three closing bytes are players, seats and protocol.
export function parseVril(packet) {
  if (packet.length < 16 || packet.readUInt32BE(0) !== 0x80000000 + packet.length || packet[4] !== 0x83) return null;
  const [players, maxPlayers, protocol] = packet.subarray(-3);
  return protocol === 3 ? { players, maxPlayers } : null;
}

export function parseQ3Info(packet, challenge) {
  const text = packet.toString("latin1", 4).replace(/\0$/, "");
  if (packet.readInt32LE(0) !== -1 || !text.startsWith("infoResponse\n\\")) return null;
  const parts = text.slice(14).trimEnd().split("\\"), info = new Map();
  for (let i = 0; i + 1 < parts.length; i += 2) info.set(parts[i], parts[i + 1]);
  if (info.get("challenge") !== challenge) return null;
  const bots = Number(info.get("bots") ?? 0);
  return { players: Number(info.get("clients")) - bots, bots, maxPlayers: Number(info.get("sv_maxclients")) };
}

export function parseCube2(packet, echo) {
  let offset = 0;
  const read = () => {
    const byte = packet.readInt8(offset++);
    if (byte === -128) { offset += 2; return packet.readInt16LE(offset - 2); }
    if (byte === -127) { offset += 4; return packet.readInt32LE(offset - 4); }
    return byte;
  };
  if (read() !== echo) return null;
  const players = read(), fields = read();
  if (fields < 5 || read() !== 260) return null;
  read(); read(); // mode and time
  return { players, maxPlayers: read() };
}

function sonicChecksum(packet) {
  let sum = 0x1234567;
  for (let i = 4; i < packet.length; i++) sum += packet[i] * (i - 3);
  return sum >>> 0;
}

/** SRB2 2.2 and Ring Racers 2.4 echo our timestamp. Ring Racers adds four revision bytes. */
export function parseSonic(packet, stamp, ring) {
  const shift = ring ? 4 : 0;
  if (packet[6] !== 13 || packet.toString("latin1", 10, 15) !== (ring ? "RingR" : "SRB2\0") ||
      packet.readUInt32LE(59 + shift) !== stamp || packet.readUInt32LE(0) !== sonicChecksum(packet)) return null;
  return { players: packet[28 + shift], maxPlayers: packet[29 + shift] };
}

// Soldat's REFRESHX frame. Never log or return it, since it holds addresses.
export function parseSoldat(frame) {
  let players = 0, bots = 0;
  for (let i = 0; i < 32; i++) {
    if (!frame[25 * i]) continue;
    if (frame.readUInt32LE(1536 + i * 4) === 0) bots++;
    else players++; // spectators keep the room open too
  }
  return { players, bots, maxPlayers: frame[1972] };
}

function querySoldat(room) {
  if (!SECRET.test(room.rconPassword || "")) return null;
  return new Promise(resolve => {
    const socket = net.createConnection({ host: "127.0.0.1", port: room.port });
    let data = Buffer.alloc(0), asked = false;
    const finish = result => { clearTimeout(timer); socket.destroy(); resolve(result); };
    const timer = setTimeout(() => finish(null), 3500);
    socket.once("error", () => finish(null));
    socket.once("end", () => finish(null));
    socket.once("connect", () => socket.write(room.rconPassword + "\r\n"));
    socket.on("data", chunk => {
      data = Buffer.concat([data, chunk]);
      if (data.length > 16384) return finish(null);
      if (!asked && data.includes("Server Version: 2.8.2\r\n")) { asked = true; socket.write("REFRESHX\r\n"); }
      const start = data.indexOf("REFRESHX\r\n") + 10;
      if (asked && start >= 10 && data.length >= start + 1992) {
        const count = parseSoldat(data.subarray(start, start + 1992));
        finish(count.maxPlayers > 0 && count.maxPlayers <= 32 ? count : null);
      }
    });
  });
}

const CS2D_INFO = Buffer.from([1, 0, 251, 1]);

/** A rented room's files belong to its own user, so ask the server instead of reading the hook's file. */
export function parseCs2dInfo(packet) {
  if (!packet.subarray(0, 4).equals(CS2D_INFO)) return null;
  let offset = 5;
  for (let i = 0; i < 2; i++) offset += 1 + packet.readUInt8(offset); // name, map
  const players = packet.readUInt8(offset), maxPlayers = packet.readUInt8(offset + 1);
  // Bit 5 adds a bot count. Whether the players include bots is not documented, so a mix stays unknown.
  const bots = packet[4] & 32 ? packet.readUInt8(offset + 3) : 0;
  return bots ? null : { players, bots, maxPlayers };
}

export function readCs2d(file, now = Date.now()) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 32 || Math.abs(now - stat.mtimeMs) > 4000) return null;
    const match = /^(\d+) (\d+) (\d+)$/.exec(fs.readFileSync(file, "utf8"));
    return match ? { players: +match[1], bots: +match[2], maxPlayers: +match[3] } : null;
  } catch { return null; }
}

/** Human players on one party room, or null when the server gave no usable answer. */
export async function queryPartyGame(room, home = hostHome()) {
  const { gameSlug: slug, port } = room;
  if (sourceGames[slug]) return querySource(room);
  if (slug === "soldat") return querySoldat(room);
  if (slug === "operation-harsh-doorstop") return queryHarshDoorstop(room);
  if (slug === "puck") return askTcp(port, "{}\n", parsePuck);
  if (slug === "mount-and-blade-warband") return askTcp(port, "GET / HTTP/1.1\r\nHost: localhost\r\n\r\n", parseWarband);
  if (slug === "cs2d" && room.customerOwned) return ask(port, CS2D_INFO, parseCs2dInfo);
  if (slug === "cs2d") {
    const echo = Buffer.concat([Buffer.from([1, 0, 250]), randomBytes(4)]);
    const count = readCs2d(path.join(roomFolder(home, slug, port), "pb-status.txt"));
    return count && ask(port, echo, packet => echo.equals(packet) ? count : null);
  }
  if (slug === "unreal-tournament-2004") return ask(port + 1, Buffer.from([121, 0, 0, 0, 0]), p => parseUT2004(p, port));
  if (slug === "nazi-zombies-portable") return ask(port, Buffer.from("8000000c025155414b450003", "hex"), parseVril);
  if (slug === "urban-terror") {
    const challenge = randomBytes(6).toString("hex");
    return ask(port, Buffer.concat([Buffer.alloc(4, 255), Buffer.from("getinfo " + challenge + "\n")]), p => parseQ3Info(p, challenge));
  }
  if (slug === "cube-2-sauerbraten") {
    const echo = 1 + randomBytes(1)[0] % 126;
    return ask(port + 1, Buffer.from([echo]), p => parseCube2(p, echo));
  }
  const ring = slug === "dr-robotniks-ring-racers", stamp = randomBytes(4).readUInt32LE(0);
  const request = Buffer.alloc(13);
  request[6] = 12;
  request[8] = ring ? 2 : 202;
  request.writeUInt32LE(stamp, 9);
  request.writeUInt32LE(sonicChecksum(request), 0);
  return ask(port, request, p => parseSonic(p, stamp, ring));
}
