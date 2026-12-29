import { rebornRecipe } from "./battlefield1943.js";
import { DST_SHUTDOWN } from "./managedRegistry.js";
import { palBinary, preparePalworld, savePalworld, waitForPalworld } from "./palworldStaging.js";
/**
 * Server recipes for games offered on the paid Dedicated plan.
 *
 * Kept apart from recipes.js for the paid hosting recipe set. Published games
 * with VPS-ready files can also be selected for Community Hosting by an admin;
 * they are never enrolled in rotation automatically. The slot cap is the one
 * thing every recipe must get right, so each one applies
 * `managedPlayerLimit(ctx)` through the
 * mechanism the game's own server documents:
 *
 *   counter-strike-source  -maxplayers N            (LinuxGSM start parameters)
 *   terraria               -maxplayers N            (Terraria serverconfig.txt)
 *   unturned               Commands.dat  MaxPlayers
 *   core-keeper            ServerConfig.json  maxNumberPlayers
 *   vintage-story          serverconfig.json  MaxClients
 *   factorio               server-settings.json  max_players
 *   rimworld-together      Configs/ServerConfig.json  MaxPlayers (refuses joins when full,
 *                          Source/Server/Hooks/TCPNetwork/ServerNetwork.cs)
 *
 * Every server keeps its files in its own folder under the host's home, named
 * pb-<server id>, so one customer's world can never be another's.
 *
 * The launch parameters come from those upstream sources. See
 * docs/dedicated-game-servers.md for VPS smoke-test results and remaining
 * client-join checks.
 */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { requirePrivateWorkshop, prepareZomboidStaging, firstZomboidConsoleInput, zomboidStartupProbe } from "./projectZomboidStaging.js";
import { prepareEnshrouded, waitForEnshrouded } from "./enshroudedStaging.js";
import { setTimeout as sleep } from "node:timers/promises";
import { prepareBedrock, bedrockConsoleCount } from "./bedrockRuntime.js";
import {minecraftRules} from "./minecraftRules.js";
import { queryMinecraftJava } from "./minecraftJavaQuery.js";
import { readCapturedLogFile } from "./managedLogs.js";
import { isLinuxPortBound } from "./portReadiness.js";
import { arkBinary, prepareArkRoom } from "./arkEvolvedStaging.js";
import { waitForValheim } from "./valheimReadiness.js";
import { waitForSatisfactory } from "./satisfactoryReadiness.js";
import { networkInterfaces } from "node:os";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { ANIV_HELPER, anivDirectory } from "./anivControl.js";
import { prepareBarotraumaRuntime } from "./barotraumaRuntime.js";
import { prepareTrackmaniaPackage } from "./trackmaniaRuntime.js";
import { openFortressHome, prepareOpenFortressRuntime } from "./openFortressRuntime.js";
import { prepareGoldenEyeRuntime } from "./goldenEyeRuntime.js";
import { isSofBase, prepareSofBaseRuntime } from "./sofRuntime.js";
const rimworldDifficulty = createRequire(import.meta.url)("./rimworldDifficulty.json");

/**
 * @param {{
 *   fs: typeof import("node:fs"),
 *   path: typeof import("node:path"),
 *   execFile: (file: string, args: string[], opts: object) => Promise<unknown>,
 *   GAMES_ROOT: string,
 *   HOST_HOME: string,
 *   gameBin: (slug: string, names: string[]) => string[],
 *   firstExisting: (paths: string[]) => string | null,
 *   managedPlayerLimit: (ctx: object, fallback?: number) => number,
 *   customerHomeDir: (dirName: string, ctx: object) => string,
 *   isolatedHomeEnv: (dirName: string) => (port: number, ctx: object) => Record<string, string>,
 *   settingToken: (slug: string, ctx: object, key: string, fallback: string) => string,
 *   settingNumber: (slug: string, ctx: object, key: string, fallback: number, min: number, max: number) => number,
 * }} deps
 */
export function createDedicatedRecipes(deps) {
  const { fs, path, execFile, GAMES_ROOT, HOST_HOME, gameBin, firstExisting, managedPlayerLimit, customerHomeDir, isolatedHomeEnv, settingToken, settingNumber } = deps;

  function fill(slug, ctx, cap = 64) {
    return settingNumber(slug, ctx, "botFill", 0, 0, Math.min(cap, managedPlayerLimit(ctx)) - 1);
  }

  /** One folder per server: the customer's home, or a rooms folder for anything else. */
  function serverDir(dirName, ctx) {
    if(ctx.identityProfile==="red-eclipse-unix-v1" && dirName==="red-eclipse-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="core-keeper-unix-v1" && dirName==="core-keeper-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="dont-starve-together-unix-v1" && dirName==="dont-starve-together-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="trackmania-unix-v1" && dirName==="trackmania-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="unturned-unix-v1" && dirName==="unturned-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="battlefield-1942-anthology-unix-v1" && dirName==="battlefield-1942-anthology-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="barotrauma-unix-v1" && dirName==="barotrauma-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="necesse-unix-v1" && dirName==="necesse-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="rimworld-together-unix-v1" && dirName==="rimworld-together-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="factorio-unix-v1" && dirName==="factorio-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if(ctx.identityProfile==="terraria-unix-v1" && dirName==="terraria-servers")return path.join(HOST_HOME,dirName,`pb-${ctx.partyId}`);
    if (ctx.customerOwned) return customerHomeDir(dirName, ctx);
    // A party's saved world outlives the party, so the group can reopen it later.
    if (dirName === "vintage-story-servers" && /^[A-Za-z0-9_-]{1,64}$/.test(String(ctx.saveKey || ""))) {
      const world = path.join(HOST_HOME, `${dirName}-rooms`, `world-${ctx.saveKey}`);
      fs.mkdirSync(world, { recursive: true, mode: 0o700 });
      return world;
    }
    const id = String(ctx.partyId || "room").replace(/[^a-zA-Z0-9_-]/g, "").slice(-24);
    const dir = path.join(HOST_HOME, `${dirName}-rooms`, `pb-${id}`);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    return dir;
  }

  function serverId(ctx) {
    return String(ctx.partyId || "room").replace(/[^a-zA-Z0-9_-]/g, "").slice(-24);
  }

  /** A name safe to put on a command line or in a config value. */
  function serverName(ctx, fallback) {
    const cleaned = String(ctx.name || fallback).replace(/[\r\n"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 48);
    return cleaned || fallback;
  }

  function xmlValue(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  }

  /** Merge values into a JSON config, keeping every key the game already wrote. */
  function mergeJsonConfig(file, values, { keepExisting = [] } = {}) {
    let current = {};
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) current = parsed;
    } catch {
      /* first start, or an unreadable file the game will rewrite */
    }
    const next = { ...current };
    for (const [key, value] of Object.entries(values)) {
      if (keepExisting.includes(key) && key in current) continue;
      next[key] = value;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  /** The console is read by these servers; a closed stdin can end them, so the pipe is kept open. */
  const keepStdinOpen = () => "";

  function requirePrivateOrOutboundStaging(game) {
    const approved = fs.statSync("/run/netns/playbound-staging-outbound", { throwIfNoEntry: false });
    const current = fs.statSync("/proc/self/ns/net");
    if (!approved || approved.dev !== current.dev || approved.ino !== current.ino) requirePrivateStaging(game);
  }

  function requirePrivateStaging(game) {
    const addresses = Object.values(networkInterfaces()).flat();
    if (!addresses.length || addresses.some(address => !address?.internal)) {
      throw new Error("Start " + game + " staging in a loopback-only network namespace");
    }
  }

  return {
    "battlefield-1943-reborn": rebornRecipe(GAMES_ROOT, HOST_HOME),
    "red-eclipse": {
      // Match the catalog's v2.0.0 portable client. The query socket is UDP
      // game port + 1, so room allocations must reserve both ports.
      portStart: 28801,
      portEnd: 28839,
      portStride: 2,
      portSpan: 2,
      protocol: "udp",
      binaries: [path.join(GAMES_ROOT, "red-eclipse", "redeclipse_server_linux")],
      resolveBinary: (candidates) => {
        const root = path.join(GAMES_ROOT, "red-eclipse");
        const version = path.join(root, "version.txt");
        if (!fs.statSync(version, { throwIfNoEntry: false })?.isFile() ||
          fs.readFileSync(version, "utf8").trim() !== "dd7a22eade908bf4aef36969509b27512cb30fd3") return null;
        return firstExisting(candidates);
      },
      cwd: () => path.join(GAMES_ROOT, "red-eclipse"),
      spawnEnv: (_port, ctx) => {
        const home = serverDir("red-eclipse-servers", ctx);
        return {
          HOME: home,
          LD_LIBRARY_PATH: path.join(GAMES_ROOT, "red-eclipse", "bin", "amd64"),
        };
      },
      prepareSpawn: async (port, ctx) => {
        if (ctx.identityProfile === "red-eclipse-unix-v1") return;
        const home = serverDir("red-eclipse-servers", ctx);
        const name = serverName(ctx, "PlayBound Red Eclipse").replace(/[;\\]/g, " ");
        const limit = Math.min(16, managedPlayerLimit(ctx));
        const config = [
          `serverport ${port}`,
          ...(Number.isInteger(ctx.settings?.botFill) ? ["sv_botbalance " + fill("red-eclipse", ctx, 16), "sv_botlimit " + fill("red-eclipse", ctx, 16)] : []),
          "servertype 1", // PlayBound owns discovery; never register an unmanaged room.
          "httpserver 0", // Do not expose the engine's default TCP 28888 listener.
          `sv_serverclients ${limit}`,
          "sv_serverspectators 1", // maxslots() includes one non-playing spectator.
          `sv_defaultmap ${settingToken("red-eclipse", ctx, "map", "rift")}`,
          `sv_serverdesc "${name}"`,
        ];
        fs.writeFileSync(path.join(home, "servinit.cfg"), `${config.join("\n")}\n`, { mode: 0o600 });
      },
      args: (port, ctx) => [`-h${serverDir("red-eclipse-servers", ctx)}`, `-sp${port}`],
    },
    "quake-ii-original": {
      // Quake II 3.20 protocol. The 2023 Enhanced client cannot join this room.
      portStart: 27981,
      portEnd: 27999,
      protocol: "udp",
      rcon: "quake3", // Quake II uses the same connectionless rcon packet.
      binaries: gameBin("quake-ii-original", ["q2ded"]),
      resolveBinary: (candidates) => ["baseq2/pak0.pak", "baseq2/pak1.pak", "baseq2/pak2.pak", "baseq2/game.so"]
        .every((name) => fs.statSync(path.join(GAMES_ROOT, "quake-ii-original", name), { throwIfNoEntry: false })?.isFile())
        ? firstExisting(candidates) : null,
      cwd: () => path.join(GAMES_ROOT, "quake-ii-original"),
      spawnEnv: (_port, ctx) => {
        const home = serverDir("quake-ii-original-servers", ctx);
        return { HOME: home, XDG_DATA_HOME: home, XDG_CONFIG_HOME: home };
      },
      args: (port, ctx) => [
        "+set", "dedicated", "1",
        "+set", "ip", "0.0.0.0",
        "+set", "port", String(port),
        "+set", "public", "0",
        "+set", "deathmatch", "1",
        "+set", "coop", "0",
        "+set", "maxclients", String(Math.min(16, managedPlayerLimit(ctx))),
        "+set", "fraglimit", String(settingNumber("quake-ii-original", ctx, "fraglimit", 30, 0, 1000)),
        "+set", "timelimit", String(settingNumber("quake-ii-original", ctx, "timelimit", 20, 0, 120)),
        "+set", "hostname",  '"' + serverName(ctx, "PlayBound Quake II (Original)").replace(/[^A-Za-z0-9 ._()-]/g, "-").slice(0,60) + '"',
        ...(ctx.rconPassword ? ["+set", "rcon_password", ctx.rconPassword] : []),
        "+map", settingToken("quake-ii-original", ctx, "map", "q2dm1"),
      ],
    },
    "soldier-of-fortune-platinum-edition": {
      // openMERC has separate game and GameSpy query sockets. Reserve both.
      portStart: 28910,
      portEnd: 28949,
      portStride: 2,
      portSpan: 2,
      protocol: "udp",
      binaries: gameBin("soldier-of-fortune-platinum-edition", ["openMerc-ded"]),
      // Two servers share these ports: openMERC (openMerc-ded) for the openMERC
      // edition, and the original Platinum 1.07f SoF.exe under Wine for the base
      // game. Neither client can join the other's server.
      resolveBinary: (candidates, ctx) => !ctx?.partyId
        ? firstExisting(candidates)
        : isSofBase(ctx)
          // startRoom checks for a binary before prepareSpawn builds the room, then
          // resolves again; the shared engine stands in until the wrapper exists.
          ? firstExisting([path.join(serverDir("sof-servers", ctx), "runtime", "run-server.sh"), path.join(GAMES_ROOT, "soldier-of-fortune-platinum-edition", "win107f", "SoF.exe")])
          : ctx.editionSlug === "openmerc" ? firstExisting([
              path.join(serverDir("openmerc-servers", ctx), "runtime", "openMerc-ded"),
              path.join(GAMES_ROOT, "soldier-of-fortune-platinum-edition", "openMerc-ded"),
            ]) : null,
      cwd: (_port, ctx) => path.join(serverDir(isSofBase(ctx) ? "sof-servers" : "openmerc-servers", ctx), "runtime"),
      spawnEnv: (port, ctx) => isSofBase(ctx)
        ? { HOME: serverDir("sof-servers", ctx), WINEPREFIX: path.join(serverDir("sof-servers", ctx), "wineprefix"), WINEDEBUG: "-all" }
        : isolatedHomeEnv("openmerc-servers")(port, ctx),
      startupReadyTimeoutMs: 120_000, // a fresh Wine prefix takes about 30 s
      prepareSpawn: async (_port, ctx) => {
        if (isSofBase(ctx)) return prepareSofBaseRuntime(path.join(GAMES_ROOT, "soldier-of-fortune-platinum-edition", "win107f"), serverDir("sof-servers", ctx));
        if (ctx.editionSlug !== "openmerc") throw new Error("The openMERC server requires the openMERC edition");
        const source = path.join(GAMES_ROOT, "soldier-of-fortune-platinum-edition");
        for (const required of ["openMerc-ded", "openmerc/gamex86.so", "openmerc/player.so", "openmerc/zz_openmerc.pak", "base/pak0.pak"]) {
          if (!fs.statSync(path.join(source, required), { throwIfNoEntry: false })?.isFile()) {
            throw new Error(`openMERC server files are incomplete: ${required}`);
          }
        }
        const runtime = path.join(serverDir("openmerc-servers", ctx), "runtime");
        fs.mkdirSync(runtime, { recursive: true, mode: 0o700 });
        for (const name of ["openMerc-ded", "openmerc", "OMsnd.so", "ref_gl3.so", "ref_gles3.so"]) {
          const from = path.join(source, name), to = path.join(runtime, name);
          if (!fs.existsSync(to) && fs.existsSync(from)) fs.cpSync(from, to, { recursive: true, force: false });
        }
        // The engine writes to <exe dir>/openmerc/user. Keep that per server.
        if (!fs.lstatSync(path.join(runtime, "openMerc-ded")).isFile()) {
          throw new Error("openMERC requires a private executable in the room directory");
        }
        fs.mkdirSync(path.join(runtime, "openmerc", "user"), { recursive: true, mode: 0o700 });
        const data = path.join(runtime, "base");
        if (!fs.existsSync(data)) fs.symlinkSync(path.join(source, "base"), data, "dir");
      },
      args: (port, ctx) => [
        ...(isSofBase(ctx) ? ["+set", "dedicated", "1"] : []),
        "+set", "port", String(port),
        "+set", "gamespyport", String(port + 1),
        "+set", "public", "0",
        "+set", "maxclients", String(Math.min(32, managedPlayerLimit(ctx))),
        "+set", "deathmatch", "1",
        "+map", settingToken("soldier-of-fortune-platinum-edition", ctx, "map", "dm/nycdm1"),
        // openMERC's config.cfg loads after early +set; apply the name last.
        "+set", "hostname", serverName(ctx, isSofBase(ctx) ? "PlayBound Soldier of Fortune" : "PlayBound openMERC"),
      ],
    },
    "open-fortress": {
      portStart: 27150,
      portEnd: 27169,
      protocol: "udp",
      rcon: "source",
      binaries: gameBin("open-fortress", ["runtime/srcds_linux"]),
      resolveBinary: (candidates, ctx) => {
        const runtime = path.join(GAMES_ROOT, "open-fortress/runtime");
        if(ctx?.identityProfile==="open-fortress-unix-v1")return firstExisting([path.join(runtime,"srcds_linux")]);
        const privateBinary = ctx && (ctx.communityServerId || ctx.partyId)
          ? path.join(openFortressHome(HOST_HOME, ctx), "runtime/srcds_linux") : null;
        return ["open_fortress/bin/server.so", "bin/steamclient.so", "open_fortress/maps/dm_2fort.bsp", "defaults/cfg/server.cfg"]
          .every(name => fs.existsSync(path.join(runtime, name))) &&
          fs.existsSync(path.join(GAMES_ROOT, "team-fortress-2/tf/tf2_misc_dir.vpk"))
          ? firstExisting([...(privateBinary ? [privateBinary] : []), ...candidates]) : null;
      },
      cwd: (_port, ctx) => path.join(openFortressHome(HOST_HOME, ctx), "runtime"),
      startupReadyTimeoutMs: 90_000,
      prepareSpawn: async (_port, ctx) => prepareOpenFortressRuntime(path.join(GAMES_ROOT, "open-fortress"), HOST_HOME, ctx),
      spawnEnv: (_port, ctx) => ctx?.identityProfile==="open-fortress-unix-v1"?{}:({
        HOME: openFortressHome(HOST_HOME, ctx),
        LD_LIBRARY_PATH: path.join(openFortressHome(HOST_HOME, ctx), "runtime/bin"),
      }),
      args: (port, ctx) => [
        // The legacy Source launcher limits the complete command line to 512
        // bytes. The private launcher and cwd make a relative mod path safe.
        "-game", "open_fortress",
        "-norestart", "-strictportbind", "-nohltv", "-ip", "0.0.0.0", "-port", String(port),
        "+clientport", String(port + 1000),
        "+exec", "playbound-managed.cfg",
        "+map", settingToken("open-fortress", ctx, "map", "dm_2fort"),
        "+maxplayers", String(Math.min(32, managedPlayerLimit(ctx))),
        "+mp_timelimit", String(settingNumber("open-fortress", ctx, "mp_timelimit", 0, 0, 600)),
        ...(typeof ctx.settings?.botFill === "number" && Number.isFinite(ctx.settings.botFill)
          ? ["+tf_bot_join_after_player", "0", "+tf_bot_quota_mode", "fill", "+tf_bot_quota", String(Math.min(Math.min(32, managedPlayerLimit(ctx)) - 1, settingNumber("open-fortress", ctx, "botFill", 0, 0, 31)))] : []),
      ],
    },
    "aneurism-iv": {
      startupTestBlocker: (_partyId, rooms) => {
        for (const room of rooms) {
          if (room.gameSlug === "aneurism-iv" && !room.customerOwned) {
            return "The community ANEURISM account is in use";
          }
        }
        return null;
      },
      // These are namespace slots, never client-connect ports.
      portStart: 27700, portEnd: 27715, protocol: "udp",
      binaries: gameBin("aneurism-iv", ["aniv_server.x86_64"]),
      resolveBinary: (candidates) => fs.existsSync(ANIV_HELPER) ? firstExisting(candidates) : null,
      cwd: (_port, ctx) => anivDirectory(ctx.partyId),
      args: () => [],
      shutdownSignalGraceMs: 130000,
      prepareSpawn: async (_port, ctx) => {
        if (!ctx.managed) throw new Error("ANEURISM requires a persistent managed server identity");
        if (ctx.customerOwned && !/^[a-f0-9]{24}$/.test(ctx.partyId)) throw new Error("Invalid ANEURISM customer room");
        const directory = anivDirectory(ctx.partyId);
        fs.mkdirSync(directory, {recursive:true,mode:0o700});
        for (const name of ["home", "data"]) fs.mkdirSync(path.join(directory,name), {recursive:true,mode:0o700});
      },
    },
    "battlefield-1942-anthology": {
      portStart: 14567,
      portEnd: 14586,
      protocol: "udp",
      binaries: gameBin("battlefield-1942-anthology", ["bf1942_lnxded"]),
      resolveBinary: (candidates,ctx)=>ctx?.identityProfile==="battlefield-1942-anthology-unix-v1"?firstExisting([path.join(GAMES_ROOT,"battlefield-1942-anthology","bf1942_lnxded.static")]):firstExisting(candidates),
      cwd: () => path.join(GAMES_ROOT, "battlefield-1942-anthology"),
      spawnEnv: (port,ctx)=>ctx?.identityProfile==="battlefield-1942-anthology-unix-v1"?{}:isolatedHomeEnv("battlefield-1942-anthology-servers")(port,ctx),
      startupReadyTimeoutMs: 60_000,
      prepareSpawn: async (port, ctx) => {
        const root = path.join(GAMES_ROOT, "battlefield-1942-anthology");
        const source = path.join(root, "mods", "bf1942", "settings");
        if (!fs.existsSync(path.join(source, "serversettings.con")) ||
            !fs.existsSync(path.join(source, "maplist.con")) ||
            !fs.existsSync(path.join(root, "mods", "bf1942", "archives"))) {
          throw new Error("Battlefield 1942 dedicated server files are incomplete");
        }
        const overlay = serverDir("battlefield-1942-anthology-servers", ctx);
        // +overlayPath resolves settings/ directly under the overlay root.
        const settings = path.join(overlay, "settings");
        if (!fs.existsSync(settings)) fs.cpSync(source, settings, { recursive: true });
        fs.mkdirSync(path.join(overlay, "logs"), { recursive: true, mode: 0o700 });
        const config = path.join(settings, "serversettings.con");
        const original = fs.readFileSync(config, "utf8");
        const map = settingToken("battlefield-1942-anthology", ctx, "map", "berlin");
        if (!/^[a-z0-9_]+$/i.test(map)) throw new Error("Invalid Battlefield map");
        const requestedMode = settingToken("battlefield-1942-anthology", ctx, "gameMode", "GPM_CQ");
        const mode = requestedMode === "GPM_COOP" ? "GPM_COOP" : "GPM_CQ";
        fs.writeFileSync(path.join(settings, "maplist.con"), `game.addLevel ${map} ${mode} bf1942\ngame.setCurrentLevel ${map} ${mode} bf1942\n`, { mode: 0o600 });
        const values = {
          "game.serverName": `"${serverName(ctx, "PlayBound Dedicated")}"`,
          "game.serverDedicated": "1",
          // Direct-IP joins work without publishing to the defunct GameSpy master.
          "game.serverInternet": "0",
          "game.serverIP": "0.0.0.0",
          "game.serverPort": String(port),
          "game.serverMaxPlayers": String(Math.min(64, managedPlayerLimit(ctx))),
          "game.serverPassword": "\"\"",
          "game.gameSpyLANPort": "0",
          "game.gameSpyPort": "0",
          "game.ASEPort": "0",
          "game.serverPunkBuster": "0",
          "game.serverCoopAiSkill": String(settingNumber("battlefield-1942-anthology", ctx, "botSkill", 75, 1, 100)),
        };
        const lines = original.split(/\r?\n/).filter((line) => !Object.keys(values).some((key) => line.startsWith(`${key} `)));
        fs.writeFileSync(config, `${lines.join("\n").trimEnd()}\n${Object.entries(values).map(([key, value]) => `${key} ${value}`).join("\n")}\n`, { mode: 0o600 });
      },
      // statusMonitor needs an interactive ncurses terminal; the agent has none.
      args: (_port, ctx) => ["+overlayPath", serverDir("battlefield-1942-anthology-servers", ctx)],
    },
    "goldeneye-source": {
      portStart: 27120,
      portEnd: 27139,
      protocol: "udp",
      rcon: "source",
      binaries: gameBin("goldeneye-source", ["run-server.sh"]),
      resolveBinary: (candidates, ctx) => {
        // Isolated servers run the sealed bundle's engine; nothing in a host home.
        if (ctx?.identityProfile === "goldeneye-source-unix-v1") return firstExisting([path.join(GAMES_ROOT, "goldeneye-source", "runtime", "srcds.exe")]);
        if (ctx) {
          const runtime = path.join(serverDir("goldeneye-source-servers", ctx), "runtime", "run-server.sh");
          if (fs.existsSync(runtime)) return runtime;
        }
        return firstExisting(candidates);
      },
      cwd: (_port, ctx) => path.join(serverDir("goldeneye-source-servers", ctx), "runtime"),
      startupReadyTimeoutMs: 90_000,
      // A fresh private Wine prefix is built on first start (about 35 s on the VPS).
      identityStartupReadyTimeoutMs: 240_000,
      spawnEnv: (_port, ctx) => {
        if (ctx?.identityProfile === "goldeneye-source-unix-v1") return {};
        const home = serverDir("goldeneye-source-servers", ctx);
        return { HOME: home, WINEPREFIX: path.join(home, "wineprefix"), WINEDEBUG: "-all", PYTHONDONTWRITEBYTECODE: "1" };
      },
      prepareSpawn: async (_port, ctx) => {
        const home = serverDir("goldeneye-source-servers", ctx);
        await prepareGoldenEyeRuntime(path.join(GAMES_ROOT,"goldeneye-source"),home,ctx);
      },
      args: (port, ctx) => [
        "-console", "-game", "gesource", "-strictportbind", "-norestart", "-ip", "0.0.0.0",
        "-port", String(port), "+map", settingToken("goldeneye-source", ctx, "map", "ge_archives"),
        "-maxplayers", String(managedPlayerLimit(ctx)),
        "+mp_timelimit", String(settingNumber("goldeneye-source", ctx, "mp_timelimit", 0, 0, 600)),
        "+exec", "pb-managed.cfg",
        ...(Number.isInteger(ctx.settings?.botFill) ? ["+ge_bot_openslots", "1", "+ge_bot_threshold", String(fill("goldeneye-source", ctx))] : []),
      ],
    },
    "counter-strike-source": {
      portStart: 27060,
      portEnd: 27070,
      protocol: "udp",
      rcon: "source",
      binaries: gameBin("counter-strike-source", ["srcds_run", "srcds_linux"]),
      resolveBinary: (candidates,ctx)=>ctx?.identityProfile==="counter-strike-source-unix-v1"?firstExisting([path.join(GAMES_ROOT,"counter-strike-source","srcds_linux")]):firstExisting(candidates),
      identityStartupReadyTimeoutMs: 300_000,
      cwd: () => path.join(GAMES_ROOT, "counter-strike-source"),
      startupReadyTimeoutMs: 60_000,
      spawnEnv: (port,ctx)=>ctx?.identityProfile==="counter-strike-source-unix-v1"?{}:isolatedHomeEnv("counter-strike-source-servers")(port,ctx),
      // Without steamclient.so in ~/.steam/sdk32 srcds runs LAN-only. Best effort: a missing
      // file is left for the operator to see in the server log rather than failing the start.
      prepareSpawn: async (_port, ctx) => {
        const root = path.join(GAMES_ROOT, "counter-strike-source");
        const source = firstExisting([path.join(root, "bin", "steamclient.so"), path.join(root, "linux32", "steamclient.so")]);
        if (!source) return;
        const sdk = path.join(ctx.customerOwned ? customerHomeDir("counter-strike-source-servers", ctx) : HOST_HOME, ".steam", "sdk32");
        const link = path.join(sdk, "steamclient.so");
        if (fs.existsSync(link)) return;
        fs.mkdirSync(sdk, { recursive: true });
        fs.symlinkSync(source, link);
      },
      args: (port, ctx) => [
        "-game", "cstrike",
        "-strictportbind",
        // Source also binds a client UDP port (27005 by default). TF2 and
        // other Source rooms may already own it even when our game port is free.
        "+clientport", String(port + 1000),
        "-nohltv",
        // srcds_run's own restart loop would hide failures from the agent.
        "-norestart",
        "+ip", "0.0.0.0",
        "-port", String(port),
        "+map", settingToken("counter-strike-source", ctx, "map", "de_dust2"),
        "-maxplayers", String(managedPlayerLimit(ctx)),
        "+mp_timelimit", String(settingNumber("counter-strike-source", ctx, "mp_timelimit", 0, 0, 600)),
        ...(Number.isInteger(ctx.settings?.botFill) ? ["+bot_join_after_player", "0", "+bot_quota_mode", "fill", "+bot_quota", String(fill("counter-strike-source", ctx))] : []),
        // srcds re-splits its command line on spaces, so the name is quoted.
        "+hostname", `"${serverName(ctx, "PlayBound Dedicated")}"`,
        ...(ctx.rconPassword ? ["+rcon_password", ctx.rconPassword] : []),
      ],
    },

    terraria: {
      portStart: 7870,
      portEnd: 7890,
      protocol: "tcp",
      binaries: gameBin("terraria", ["1458/Linux/TerrariaServer.bin.x86_64", "TerrariaServer.bin.x86_64", "TerrariaServer"]),
      cwd: () => path.join(GAMES_ROOT, "terraria", "1458", "Linux"),
      stdin: keepStdinOpen,
      startupReadyTimeoutMs: 180_000,
      identityStartupReadyTimeoutMs: 600_000,
      // Terraria keeps worlds under XDG_DATA_HOME/HOME; both point at the server's own folder.
      spawnEnv: (port,ctx)=>ctx.identityProfile==="terraria-unix-v1"?{}:isolatedHomeEnv("terraria-servers")(port,ctx),
      prepareSpawn: async (_port, ctx) => {
        fs.mkdirSync(path.join(serverDir("terraria-servers", ctx), "Worlds"), { recursive: true, mode: 0o700 });
      },
      args: (port, ctx) => [
        "-port", String(port),
        "-maxplayers", String(managedPlayerLimit(ctx)),
        // An absolute world path inside this server's folder; created on first start.
        "-world", path.join(serverDir("terraria-servers", ctx), "Worlds", "world.wld"),
        "-autocreate", "2",
        "-worldname", serverName(ctx, "PlayBound"),
        "-noupnp",
      ],
    },

    unturned: {
      portStart: 27075,
      portEnd: 27099,
      portStride: 3,
      portSpan: 3,
      protocol: "udp",
      binaries: gameBin("unturned", ["ServerHelper.sh"]),
      resolveBinary: (candidates,ctx)=>ctx?.identityProfile==="unturned-unix-v1"?firstExisting([path.join(GAMES_ROOT,"unturned","Unturned_Headless.x86_64")]):firstExisting(candidates),
      cwd: () => path.join(GAMES_ROOT, "unturned"),
      stdin: keepStdinOpen,
      shutdownCommand: "Shutdown\n",
      shutdownGraceMs: 20_000,
      startupReadyTimeoutMs: 90_000,
      spawnEnv: (port,ctx)=>ctx?.identityProfile==="unturned-unix-v1"?{}:isolatedHomeEnv("unturned-servers")(port,ctx),
      prepareSpawn: async (_port, ctx) => {
        const data = serverDir("unturned-servers", ctx);
        const servers = path.join(GAMES_ROOT, "unturned", "Servers");
        fs.mkdirSync(servers, { recursive: true });
        const link = path.join(servers, `pb-${serverId(ctx)}`);
        if (fs.existsSync(link)) {
          if (!fs.lstatSync(link).isSymbolicLink() || fs.readlinkSync(link) !== data) {
            throw new Error("Unturned server data path is already occupied");
          }
        } else fs.symlinkSync(data, link, "dir");
        const tokenFile = path.join(data, "gslt.txt");
        // Anonymous startup is only useful for the admin spawn/usage test.
        // Unturned requires a GSLT for Internet servers joined by address.
        const token = fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, "utf8").trim() : null;
        if (!token && !ctx.testSpawn) throw new Error("An Unturned Steam game-server login token is required in this server's private gslt.txt for Internet hosting");
        if (token !== null && !/^[A-Fa-f0-9]{20,64}$/.test(token)) throw new Error("Invalid Unturned game-server login token");
        const configDir = path.join(data, "Server");
        fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
        const requestedMap = settingToken("unturned", ctx, "map", "PEI");
        const map = ["PEI", "Washington", "Yukon", "Russia", "Germany"].includes(requestedMap) ? requestedMap : "PEI";
        const requestedPerspective = settingToken("unturned", ctx, "perspective", "Both");
        const perspective = ["Both", "First", "Third", "Vehicle"].includes(requestedPerspective) ? requestedPerspective : "Both";
        fs.writeFileSync(path.join(configDir, "Commands.dat"),
          `Name ${serverName(ctx, "PlayBound Dedicated")}\nMap ${map}\nMaxPlayers ${managedPlayerLimit(ctx)}\nPort ${_port}\nPerspective ${perspective}\n${ctx.settings?.pve === true ? "PvE\n" : ""}${ctx.settings?.cheats === true ? "Cheats\n" : ""}${token ? `GSLT ${token}\n` : ""}`,
          { mode: 0o600 });
      },
      args: (_port, ctx) => [
        `${ctx.identityProfile!=="unturned-unix-v1" && ctx.testSpawn && !fs.existsSync(path.join(serverDir("unturned-servers", ctx), "gslt.txt")) ? "+LanServer" : "+InternetServer"}/pb-${serverId(ctx)}`,
      ],
    },

    "rimworld-together": {
      portStart: 25590,
      portEnd: 25610,
      protocol: "tcp",
      binaries: gameBin("rimworld-together", ["RTServer"]),
      // The server keeps Configs/, Assets/, Backups/ and Logs/ under its working directory.
      cwd: (_port, ctx) => serverDir("rimworld-together-servers", ctx),
      stdin: keepStdinOpen,
      spawnEnv: (port,ctx)=>ctx.identityProfile==="rimworld-together-unix-v1"?{}:isolatedHomeEnv("rimworld-together-servers")(port,ctx),
      prepareSpawn: async (port, ctx) => {
        mergeJsonConfig(path.join(serverDir("rimworld-together-servers", ctx), "Configs", "ServerConfig.json"), {
          Name: serverName(ctx, "PlayBound Dedicated"),
          IP: "0.0.0.0",
          Port: port,
          MaxPlayers: managedPlayerLimit(ctx),
          // A paid private server is joined by address, not listed publicly.
          EnableServerBrowser: false,
          EnableServerTelemetry: false,
          UseUPnP: false,
          Description: String(ctx.settings?.description || ""),
          DiscordURL: String(ctx.settings?.discordUrl || ""),
          UseClientSave: ctx.settings?.useClientSave !== false,
          DisplayChatInConsole: ctx.settings?.displayChat === true,
        });
        mergeJsonConfig(path.join(serverDir("rimworld-together-servers", ctx), "Configs", "BackupConfig.json"), {
          AutomaticBackups: ctx.settings?.automaticBackups !== false,
          IntervalHours: settingNumber("rimworld-together", ctx, "backupIntervalHours", 1, 1, 168),
          Amount: settingNumber("rimworld-together", ctx, "backupCount", 6, 1, 100),
          AutomaticDeletion: true,
        });
        mergeJsonConfig(path.join(serverDir("rimworld-together-servers", ctx), "Configs", "ChatConfig.json"), {
          EnableMoTD: Boolean(ctx.settings?.messageOfTheDay), MessageOfTheDay: String(ctx.settings?.messageOfTheDay || ""),
          LoginNotifications: ctx.settings?.loginNotifications === true, DisconnectNotifications: ctx.settings?.disconnectNotifications === true,
        });
        mergeJsonConfig(path.join(serverDir("rimworld-together-servers", ctx), "Configs", "ModConfig.json"), {
          AllowAllMods: ctx.settings?.allowAllMods === true, EnforceSettings: ctx.settings?.enforceModSettings === true,
        });
        const storyteller = settingToken("rimworld-together", ctx, "storyteller", "player-choice");
        mergeJsonConfig(path.join(serverDir("rimworld-together-servers", ctx), "Configs", "StorytellerConfig.json"), {
          IsEnforced: storyteller !== "player-choice", DefName: storyteller === "player-choice" ? "" : storyteller,
        });
        // Leave an existing world's custom difficulty intact unless the owner
        // explicitly changes one of these fields in PlayBound.
        const difficulty = {};
        for (const field of rimworldDifficulty) {
          const value = ctx.settings?.[`difficulty.${field.key}`];
          if (typeof value === typeof field.default && (typeof value !== "number" || (Number.isFinite(value) && value >= field.min && value <= field.max))) difficulty[field.key] = value;
        }
        if (Object.keys(difficulty).length) mergeJsonConfig(path.join(serverDir("rimworld-together-servers", ctx), "Configs", "DifficultyConfig.json"), difficulty);
      },
      args: () => [],
    },

    "core-keeper": {
      portStart: 1300,
      portEnd: 1320,
      portStride: 2, // Steam query socket uses game port + 1.
      protocol: "udp",
      binaries: gameBin("core-keeper", ["CoreKeeperServer"]),
      // Core Keeper's world generation needs a display even in -batchmode.
      // -nographics disables the GPU work and leaves startup stalled.
      resolveBinary: (candidates) => firstExisting(candidates) && fs.existsSync("/usr/bin/xvfb-run") ? "/usr/bin/xvfb-run" : null,
      cwd: () => path.join(GAMES_ROOT, "core-keeper"),
      stdin: keepStdinOpen,
      startupReadyTimeoutMs: 90_000,
      spawnEnv: (port, ctx) => ctx?.identityProfile === "core-keeper-unix-v1" ? {} : isolatedHomeEnv("core-keeper-servers")(port, ctx),
      prepareSpawn: async (_port, ctx) => {
        const steamClient = firstExisting(gameBin("core-keeper", ["linux64/steamclient.so", "steamclient.so"]));
        if (steamClient) {
          const sdk = path.join(serverDir("core-keeper-servers", ctx), ".steam", "sdk64");
          fs.mkdirSync(sdk, { recursive: true, mode: 0o700 });
          const link = path.join(sdk, "steamclient.so");
          if (!fs.existsSync(link)) fs.symlinkSync(steamClient, link);
        }
        // ServerConfig.json sits in the data path. The world and game id are kept once
        // the game has chosen them; the player cap is set on every start.
        mergeJsonConfig(path.join(serverDir("core-keeper-servers", ctx), "data", "ServerConfig.json"), {
          gameId: "",
          world: 0,
          worldName: serverName(ctx, "PlayBound"),
          worldSeed: 0,
          maxNumberPlayers: managedPlayerLimit(ctx),
          maxNumberPacketsSentPerFrame: 1,
        }, { keepExisting: ["gameId", "world", "worldName", "worldSeed", "maxNumberPacketsSentPerFrame"] });
      },
      args: (port, ctx) => {
        const data = path.join(serverDir("core-keeper-servers", ctx), "data");
        return ["-a", "--", path.join(GAMES_ROOT, "core-keeper", "CoreKeeperServer"), "-batchmode", "-ip", "0.0.0.0", "-port", String(port), "-maxplayers", String(managedPlayerLimit(ctx)), "-datapath", data, "-logfile", path.join(data, "server.log")];
      },
    },

    "vintage-story": {
      portStart: 42420,
      portEnd: 42440,
      protocol: "both",
      binaries: gameBin("vintage-story", ["VintagestoryServer", "server.sh"]),
      cwd: () => path.join(GAMES_ROOT, "vintage-story"),
      stdin: keepStdinOpen,
      startupReadyTimeoutMs: 90_000,
      spawnEnv: isolatedHomeEnv("vintage-story-servers"),
      prepareSpawn: async (port, ctx) => {
        const file = path.join(serverDir("vintage-story-servers", ctx), "data", "serverconfig.json");
        if (!fs.existsSync(file)) return;
        // Older recipes wrote only these overrides, suppressing the engine's default roles.
        const config = JSON.parse(fs.readFileSync(file, "utf8"));
        if (Object.keys(config).sort().join(",") === "AdvertiseServer,MaxClients,Port,ServerName,Upnp") {
          fs.renameSync(file, file + ".legacy");
        }
      },
      args: (port, ctx) => [
        "--dataPath", path.join(serverDir("vintage-story-servers", ctx), "data"),
        "--withconfig", JSON.stringify({
          ServerName: serverName(ctx, "PlayBound Dedicated"), Port: port,
          MaxClients: managedPlayerLimit(ctx), AdvertiseServer: false, Upnp: false,
        }),
      ],
    },

    ...(process.env.PLAYBOUND_MINECRAFT_BEDROCK_STAGING === "1" ? {
      "minecraft-bedrock": {
        portStart: 39132, portEnd: 39149, protocol: "both",
        binaries: gameBin("minecraft-bedrock", ["bedrock_server"]),
        cwd: (_port, ctx) => serverDir("minecraft-bedrock-servers", ctx),
        spawnEnv: (_port, ctx) => ({ HOME: serverDir("minecraft-bedrock-servers", ctx), LD_LIBRARY_PATH: path.join(GAMES_ROOT, "minecraft-bedrock") }),
        stdin: keepStdinOpen, shutdownCommand: "stop\n", shutdownGraceMs: 30000,
        startupReadyTimeoutMs: 120000, readinessRequirement: "accept Bedrock signaling and answer its player-list command",
        args: (port, ctx) => {
          requirePrivateOrOutboundStaging("Minecraft Bedrock");
          prepareBedrock(path.join(GAMES_ROOT, "minecraft-bedrock"), serverDir("minecraft-bedrock-servers", ctx), port, serverName(ctx, "PlayBound Bedrock"), managedPlayerLimit(ctx),ctx.settings);
          return [];
        },
        waitReady: async (room, child, timeoutMs) => {
          const deadline = Date.now() + timeoutMs;
          while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
            if (isLinuxPortBound(room.port, "tcp") && await bedrockConsoleCount(room)) return true;
            await sleep(500);
          }
          return false;
        },
      },
    } : {}),
    ...(process.env.PLAYBOUND_MINECRAFT_JAVA_STAGING === "1" ? {
      "minecraft-java": {
        portStart: 32930, portEnd: 32949, protocol: "tcp",
        binaries: [path.join(GAMES_ROOT, "..", "jre", "temurin-25", "bin", "java")],
        resolveBinary: candidates => fs.statSync(path.join(GAMES_ROOT, "minecraft-java", "server.jar"), { throwIfNoEntry: false })?.isFile()
          ? firstExisting(candidates) : null,
        cwd: (_port, ctx) => serverDir("minecraft-java-servers", ctx),
        stdin: keepStdinOpen, shutdownCommand: "stop\n", shutdownGraceMs: 30000,
        startupReadyTimeoutMs: 180000, readinessRequirement: "answer a Minecraft server status request",
        args: (port, ctx) => {
          requirePrivateStaging("Minecraft Java");
          const master = path.join(GAMES_ROOT, "minecraft-java");
          const dir = serverDir("minecraft-java-servers", ctx);
          const acceptance = path.join(master, "eula.txt");
          if (!fs.existsSync(acceptance) || !/^eula=true$/m.test(fs.readFileSync(acceptance, "utf8"))) {
            throw new Error("Minecraft Java staging requires operator acceptance of the Minecraft EULA.");
          }
          fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
          const roomAcceptance = path.join(dir, ".eula-" + randomBytes(8).toString("hex"));
          try {
            fs.writeFileSync(roomAcceptance, "eula=true\n", { mode: 0o600, flag: "wx" });
            fs.renameSync(roomAcceptance, path.join(dir, "eula.txt"));
          } finally { fs.rmSync(roomAcceptance, { force: true }); }
          fs.writeFileSync(path.join(dir, "server.properties"), [
            "server-ip=127.0.0.1", "server-port=" + port, "max-players=" + managedPlayerLimit(ctx),
            "online-mode=true", "enable-status=true", "enable-query=false", "enable-rcon=false",
            "level-name=world", "view-distance=4", "simulation-distance=3", ...minecraftRules(dir,false,ctx.settings), "",
          ].join("\n"), { mode: 0o600 });
          return ["-Xms256M", "-Xmx1500M", "-jar", path.join(master, "server.jar"), "nogui"];
        },
        waitReady: async (room, child, timeoutMs) => {
          const deadline = Date.now() + timeoutMs;
          while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
            if (await queryMinecraftJava(room.port)) return true;
            await sleep(500);
          }
          return false;
        },
      },
    } : {}),
    ...(process.env.PLAYBOUND_ARK_EVOLVED_STAGING === "1" ? {
      "ark-survival-evolved": {
        portStart: 32970, portEnd: 32990, portStride: 3, portSpan: 3, protocol: "udp",
        binaries: gameBin("ark-survival-evolved", [arkBinary]),
        resolveBinary: (candidates, ctx) => firstExisting(ctx?.partyId
          ? [path.join(serverDir("ark-evolved-servers", ctx), arkBinary), ...candidates] : candidates),
        cwd: (_port, ctx) => path.join(serverDir("ark-evolved-servers", ctx), "ShooterGame/Binaries/Linux"),
        prepareSpawn: async (_port, ctx) => {
          requirePrivateOrOutboundStaging("ARK: Survival Evolved");
          await prepareArkRoom(path.join(GAMES_ROOT, "ark-survival-evolved"), serverDir("ark-evolved-servers", ctx));
        },
        spawnEnv: (_port, ctx) => ({ HOME: serverDir("ark-evolved-servers", ctx) }),
        args: (port, ctx) => [
          "TheIsland?listen?SessionName=PlayBound Staging?Port=" + port + "?QueryPort=" + (port + 2) +
            "?MaxPlayers=" + managedPlayerLimit(ctx) + "?RCONEnabled=False",
          "-server", "-log", "-NoBattlEye",
        ],
        shutdownSignal: "SIGINT", shutdownSignalGraceMs: 45000, startupReadyTimeoutMs: 240000,
        readinessRequirement: "answer an ARK server query",
        waitReady: async (room, child, timeoutMs, query) => {
          const deadline = Date.now() + timeoutMs;
          while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
            if (await query(room)) return true;
            await sleep(750);
          }
          return false;
        },
      },
    } : {}),
    ...(process.env.PLAYBOUND_PALWORLD_STAGING === "1" ? {
      palworld: {
        portStart: 33010, portEnd: 33029, portStride: 3, portSpan: 3, protocol: "both",
        binaries: gameBin("palworld", [palBinary]),
        resolveBinary: (candidates, ctx) => firstExisting(ctx?.partyId
          ? [path.join(serverDir("palworld-servers", ctx), palBinary), ...candidates] : candidates),
        cwd: (_port, ctx) => serverDir("palworld-servers", ctx),
        spawnEnv: (_port, ctx) => ({ HOME: serverDir("palworld-servers", ctx) }),
        prepareSpawn: async (port, ctx) => {
          requirePrivateStaging("Palworld");
          await preparePalworld(path.join(GAMES_ROOT, "palworld"), serverDir("palworld-servers", ctx), port,
            managedPlayerLimit(ctx), serverName(ctx, "PlayBound"));
        },
        args: port => ["Pal", "-useperfthreads", "-port=" + port, "-queryport=" + (port + 2)],
        saveBeforeManagedStop: savePalworld, waitReady: waitForPalworld, startupReadyTimeoutMs: 180000,
        shutdownSignal: "SIGINT", shutdownSignalGraceMs: 45000,
        readinessRequirement: "answer its authenticated player-list request",
      },
    } : {}),
    ...(process.env.PLAYBOUND_RUST_STAGING === "1" ? {
      rust: {
        portStart: 32950, portEnd: 32969, portStride: 3, portSpan: 3, protocol: "both",
        binaries: gameBin("rust", ["RustDedicated"]),
        resolveBinary: (candidates, ctx) => firstExisting(ctx?.partyId
          ? [path.join(serverDir("rust-servers", ctx), "RustDedicated"), ...candidates] : candidates),
        cwd: (_port, ctx) => serverDir("rust-servers", ctx),
        spawnEnv: (_port, ctx) => ({ HOME: serverDir("rust-servers", ctx), LD_LIBRARY_PATH: path.join(GAMES_ROOT, "rust") }),
        shutdownSignal: "SIGINT", shutdownSignalGraceMs: 45000, startupReadyTimeoutMs: 240000,
        readinessRequirement: "finish starting and answer a Rust server query",
        prepareSpawn: async (_port, ctx) => {
          requirePrivateOrOutboundStaging("Rust");
          const master = path.join(GAMES_ROOT, "rust");
          const dir = serverDir("rust-servers", ctx);
          fs.copyFileSync(path.join(master, "RustDedicated"), path.join(dir, "RustDedicated"));
          for (const asset of ["Bundles", "RustDedicated_Data", "UnityPlayer.so", "libsteam_api.so", "steamclient.so", "steam_appid.txt"]) {
            const dest = path.join(dir, asset), source = path.join(master, asset);
            if (!fs.lstatSync(dest, { throwIfNoEntry: false })) fs.symlinkSync(source, dest);
            else if (fs.readlinkSync(dest) !== source) throw new Error("Invalid Rust room asset");
          }
          const config = path.join(dir, "cfg");
          if (!fs.existsSync(config)) fs.cpSync(path.join(master, "cfg"), config, { recursive: true });
          const log = path.join(dir, "server.log");
          if (fs.existsSync(log)) fs.renameSync(log, log + ".previous");
        },
        args: (port, ctx) => ["-batchmode", "-nographics", "+server.ip", "127.0.0.1", "+server.port", String(port),
          "+server.queryport", String(port + 1), "+rcon.ip", "127.0.0.1", "+rcon.port", String(port + 2),
          "+app.port", "1-", "+server.identity", "playbound", "+server.hostname", serverName(ctx, "PlayBound"),
          "+server.maxplayers", String(managedPlayerLimit(ctx)), "+server.worldsize", "1000", "+server.seed", "101",
          "-logfile", path.join(serverDir("rust-servers", ctx), "server.log")],
        waitReady: async (room, child, timeoutMs, query) => {
          const deadline = Date.now() + timeoutMs;
          const log = child.spawnargs[child.spawnargs.indexOf("-logfile") + 1];
          let started = false;
          while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
            if (!started) started = (await readCapturedLogFile(log, [], false)).lines.some(line => line.includes("Server startup complete"));
            if (started && await query(room)) return true;
            await sleep(750);
          }
          return false;
        },
      },
    } : {}),
    ...(process.env.PLAYBOUND_SEVEN_DAYS_STAGING === "1" ? {
      "7-days-to-die": {
        portStart: 32900, portEnd: 32919, portStride: 4, portSpan: 4, protocol: "both",
        binaries: gameBin("7-days-to-die", ["7DaysToDieServer.x86_64"]),
        cwd: () => path.join(GAMES_ROOT, "7-days-to-die"),
        startupReadyTimeoutMs: 180_000, shutdownSignalGraceMs: 45_000,
        prepareSpawn: async (_port, ctx) => {
          requirePrivateOrOutboundStaging("7 Days to Die");
          try {
            await execFile("/usr/bin/python3", [
              fileURLToPath(new URL("./tools/seven-days-observer.py", import.meta.url)),
              path.join(GAMES_ROOT, "7-days-to-die"), serverDir("seven-days-servers", ctx),
            ], { timeout: 30000 });
          } catch {
            console.warn("[7-days-to-die] Player counter unavailable. Check the host .NET SDK and game assembly compatibility.");
          }
        },
        spawnEnv: (_port, ctx) => ({
          HOME: serverDir("seven-days-servers", ctx),
          LD_LIBRARY_PATH: path.join(GAMES_ROOT, "7-days-to-die"),
        }),
        readinessRequirement: "load the world and register with Steam",
        waitReady: async (room, child, timeoutMs) => {
          const filename = child.spawnargs[child.spawnargs.indexOf("-logfile") + 1];
          const deadline = Date.now() + timeoutMs;
          while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
            const { lines } = await readCapturedLogFile(filename, [], false);
            if (lines.some(line => line.includes("Could not initialize GameServer"))) return false;
            if (lines.some(line => line.endsWith("INF StartGame done")) &&
                lines.some(line => line.includes("GameServer.LogOn successful")) &&
                isLinuxPortBound(room.port, "both")) return true;
            await sleep(500);
          }
          return false;
        },
        args: (port, ctx) => {
          requirePrivateOrOutboundStaging("7 Days to Die");
          const dir = serverDir("seven-days-servers", ctx);
          const install = path.join(GAMES_ROOT, "7-days-to-die");
          const log = path.join(dir, "server.log");
          if (fs.existsSync(log)) fs.renameSync(log, log + ".previous");
          execFileSync("/usr/bin/python3", [
            fileURLToPath(new URL("./tools/seven-days-config.py", import.meta.url)), install, dir,
            String(port), String(managedPlayerLimit(ctx)), serverName(ctx, "PlayBound"),
          ], { timeout: 5000 });
          return ["-batchmode", "-nographics", "-dedicated", "-configfile=" + path.join(dir, "serverconfig.xml"),
            "-logfile", path.join(dir, "server.log")];
        },
      },
    } : {}),
    ...(process.env.PLAYBOUND_ENSHROUDED_STAGING === "1" ? {
      enshrouded: {
        portStart: 33637, portEnd: 33652, protocol: "udp",
        binaries: ["/usr/bin/xvfb-run"],
        resolveBinary: candidates => [
          "/usr/lib/wine/wine64", fileURLToPath(new URL("./enshrouded-console.exe", import.meta.url)),
          path.join(GAMES_ROOT, "enshrouded", "enshrouded_server.exe"),
        ].every(file => fs.statSync(file, { throwIfNoEntry: false })?.isFile()) ? firstExisting(candidates) : null,
        cwd: (_port, ctx) => serverDir("enshrouded-servers", ctx),
        stdin: keepStdinOpen, shutdownCommand: "stop\n", shutdownGraceMs: 30000,
        startupReadyTimeoutMs: 160000, waitReady: waitForEnshrouded,
        readinessRequirement: "answer an Enshrouded Steam query",
        prepareSpawn: (port, ctx) => {
          requirePrivateOrOutboundStaging("Enshrouded");
          if (!ctx.managed || !ctx.customerOwned) throw Error("Enshrouded requires a private managed room");
          prepareEnshrouded(path.join(GAMES_ROOT, "enshrouded"), serverDir("enshrouded-servers", ctx),
            port, serverName(ctx, "PlayBound"), managedPlayerLimit(ctx));
        },
        spawnEnv: (_port, ctx) => {
          const home = serverDir("enshrouded-servers", ctx);
          return { HOME: home, WINEPREFIX: path.join(home, ".wine"), WINEDEBUG: "-all", WINEDLLOVERRIDES: "mscoree,mshtml=" };
        },
        args: () => ["-a", "/usr/lib/wine/wine64", fileURLToPath(new URL("./enshrouded-console.exe", import.meta.url))],
      },
    } : {}),
    ...(process.env.PLAYBOUND_ZOMBOID_STAGING === "1" ? {
      "project-zomboid": {
        portStart: 32801, portEnd: 32820, portStride: 2, portSpan: 2, protocol: "udp",
        binaries: gameBin("project-zomboid", ["jre64/bin/java"]),
        cwd: () => path.join(GAMES_ROOT, "project-zomboid"),
        startupProbe: zomboidStartupProbe,
        startupReadyTimeoutMs: 180_000,
        shutdownCommand: "quit\n", shutdownGraceMs: 30_000,
        stdin: (_port, ctx) => firstZomboidConsoleInput(serverDir("zomboid-servers", ctx)),
        spawnEnv: (_port, ctx) => ({
          HOME: serverDir("zomboid-servers", ctx),
          LD_LIBRARY_PATH: [path.join(GAMES_ROOT, "project-zomboid/linux64"), path.join(GAMES_ROOT, "project-zomboid")].join(":"),
        }),
        args: (port, ctx) => {
          const steam = process.env.PLAYBOUND_ZOMBOID_STEAM_STAGING === "1";
          if (steam) requirePrivateOrOutboundStaging("Project Zomboid");
          else requirePrivateStaging("Project Zomboid");
          if (ctx.settings?.skillRecoveryJournal) {
            if (!ctx.customerOwned || !ctx.managed) throw Error("Workshop needs an isolated managed room");
            requirePrivateWorkshop(path.join(GAMES_ROOT, "project-zomboid"));
          }
          return prepareZomboidStaging(serverDir("zomboid-servers", ctx), path.join(GAMES_ROOT, "project-zomboid"),
            port, managedPlayerLimit(ctx), serverName(ctx, "PlayBound"), steam, ctx.settings?.skillRecoveryJournal);
        },
      },
    } : {}),
    ...(process.env.PLAYBOUND_SATISFACTORY_STAGING === "1" ? {
      satisfactory: {
        portStart: 32777, portEnd: 32796, portStride: 2, portSpan: 2,
        protocol: "both",
        binaries: gameBin("satisfactory", ["FactoryServer.sh"]),
        cwd: () => path.join(GAMES_ROOT, "satisfactory"),
        waitReady: waitForSatisfactory,
        readinessRequirement: "report healthy through the dedicated server API",
        startupReadyTimeoutMs: 180_000,
        shutdownSignalGraceMs: 30_000,
        spawnEnv: (_port, ctx) => {
          const home = serverDir("satisfactory-servers", ctx);
          return { HOME: home, XDG_CONFIG_HOME: path.join(home, ".config") };
        },
        args: (port, ctx) => {
          // A fresh server allows the first client to claim administrator access.
          // Staging is safe only inside a loopback-only network namespace.
          requirePrivateStaging("Satisfactory");
          return ["-unattended", "-Port=" + port, "-ReliablePort=" + (port + 1),
            "-ini:Game:[/Script/Engine.GameSession]:MaxPlayers=" + managedPlayerLimit(ctx)];
        },
      },
    } : {}),
    ...(process.env.PLAYBOUND_VALHEIM_STAGING === "1" ? {
      valheim: {
        portStart: 32456, portEnd: 32485, portStride: 3, portSpan: 3,
        protocol: "udp",
        shutdownSignal: "SIGINT",
        shutdownSignalGraceMs: 30_000,
        binaries: gameBin("valheim", ["valheim_server.x86_64"]),
        cwd: () => path.join(GAMES_ROOT, "valheim"),
        waitReady: waitForValheim,
        readinessRequirement: "register with Steam and open its game port",
        startupReadyTimeoutMs: 180_000,
        spawnEnv: (port, ctx) => ({
          ...isolatedHomeEnv("valheim-servers")(port, ctx),
          SteamAppId: "892970",
          LD_LIBRARY_PATH: path.join(GAMES_ROOT, "valheim", "linux64"),
        }),
        args: (port, ctx) => {
          const dir = serverDir("valheim-servers", ctx);
          const passwordFile = path.join(dir, "join-password");
          try {
            fs.writeFileSync(passwordFile, randomBytes(16).toString("hex"), { flag: "wx", mode: 0o600 });
          } catch (error) {
            if (error.code !== "EEXIST") throw error;
          }
          const password = fs.readFileSync(passwordFile, "utf8").trim();
          if (password.length < 5) throw new Error("Valheim requires a join password of at least five characters");
          const log = path.join(dir, "server.log");
          // Keep one diagnostic log but never accept a previous boot's Steam registration.
          try { fs.renameSync(log, path.join(dir, "server.previous.log")); }
          catch (error) { if (error.code !== "ENOENT") throw error; }
          return ["-nographics", "-batchmode", "-name", serverName(ctx, "PlayBound Valheim"),
            "-public", "0", "-port", String(port), "-world", "Dedicated", "-savedir", dir,
            "-password", password, "-logFile", log];
        },
      },
    } : {}),
    factorio: {
      portStart: 34197,
      portEnd: 34217,
      protocol: "udp",
      binaries: gameBin("factorio", ["bin/x64/factorio", "factorio"]),
      cwd: () => path.join(GAMES_ROOT, "factorio"),
      stdin: keepStdinOpen,
      startupReadyTimeoutMs: 120_000,
      spawnEnv: (port,ctx)=>ctx.identityProfile==="factorio-unix-v1"?{}:isolatedHomeEnv("factorio-servers")(port,ctx),
      identityStartupReadyTimeoutMs: 660_000,
      prepareSpawn: async (_port, ctx) => {
        const dir = serverDir("factorio-servers", ctx);
        const configIni = path.join(dir, "config.ini");
        const save = path.join(dir, "saves", "save.zip");
        fs.mkdirSync(path.join(dir, "saves"), { recursive: true, mode: 0o700 });
        // Factorio's documented config.ini: read game data from the install, write everything to this server's folder.
        fs.writeFileSync(configIni, `[path]\nread-data=${path.join(GAMES_ROOT, "factorio", "data")}\nwrite-data=${dir}\n`, { mode: 0o600 });
        mergeJsonConfig(path.join(dir, "server-settings.json"), {
          name: serverName(ctx, "PlayBound Dedicated"),
          description: "Hosted by PlayBound",
          tags: [],
          max_players: managedPlayerLimit(ctx),
          // Joined by address, not listed publicly.
          visibility: { public: false, lan: false },
          require_user_verification: true,
          allow_commands: "admins-only",
          autosave_interval: 10,
          autosave_slots: 5,
          auto_pause: true,
          autosave_only_on_server: true,
        });
        if (!fs.existsSync(save)) {
          const binary = firstExisting(gameBin("factorio", ["bin/x64/factorio", "factorio"]));
          if (!binary) return;
          await execFile(binary, ["--config", configIni, "--create", save], { timeout: 120_000 });
        }
      },
      args: (port, ctx) => {
        const dir = serverDir("factorio-servers", ctx);
        return [
          "--config", path.join(dir, "config.ini"),
          "--start-server", path.join(dir, "saves", "save.zip"),
          "--server-settings", path.join(dir, "server-settings.json"),
          "--port", String(port),
          "--bind", "0.0.0.0",
        ];
      },
    },

    necesse: {
      portStart: 14160,
      portEnd: 14180,
      protocol: "udp",
      binaries: gameBin("necesse", ["jre/bin/java"]),
      cwd: () => path.join(GAMES_ROOT, "necesse"),
      stdin: keepStdinOpen,
      shutdownCommand: "stop\n",
      shutdownGraceMs: 20_000,
      startupReadyTimeoutMs: 120_000,
      spawnEnv: (port,ctx)=>ctx.identityProfile==="necesse-unix-v1"?{}:isolatedHomeEnv("necesse-servers")(port,ctx),
      prepareSpawn: async (_port, ctx) => {
        fs.mkdirSync(serverDir("necesse-servers", ctx), { recursive: true, mode: 0o700 });
      },
      args: (port, ctx) => [
        "-jar", path.join(GAMES_ROOT, "necesse", "Server.jar"),
        "-nogui", "-world", "PlayBound", "-port", String(port),
        "-slots", String(managedPlayerLimit(ctx)),
        "-datadir", serverDir("necesse-servers", ctx),
        "-pausewhenempty", "0",
      ],
    },

    "dont-starve-together": {
      stdin: () => "",
      shutdownCommand: DST_SHUTDOWN,
      shutdownGraceMs: 30_000,
      portStart: 11020,
      portEnd: 11041,
      portStride: 3,
      portSpan: 3,
      protocol: "udp",
      binaries: gameBin("dont-starve-together", ["bin64/dontstarve_dedicated_server_nullrenderer_x64"]),
      cwd: () => path.join(GAMES_ROOT, "dont-starve-together", "bin64"),
      startupReadyTimeoutMs: 180_000,
      startupTestBlocker: (partyId) => {
        const dir = serverDir("dont-starve-together-servers", {partyId});
        const token = path.join(dir, "PlayBound", "Cluster_1", "cluster_token.txt");
        try {
          const file = fs.lstatSync(token, {throwIfNoEntry: false});
          if (file?.isFile() && file.size > 0 && file.size <= 65536 &&
              fs.readFileSync(token, "utf8").trim()) return null;
        } catch {
          // An unreadable test credential is a prerequisite failure, not a failed launch.
        }
        return "Add a private Klei cluster token to the test room and retry";
      },
      spawnEnv: (port,ctx)=>ctx?.identityProfile==="dont-starve-together-unix-v1"?{}:isolatedHomeEnv("dont-starve-together-servers")(port,ctx),
      prepareSpawn: async (port, ctx) => {
        const root = path.join(serverDir("dont-starve-together-servers", ctx), "PlayBound", "Cluster_1");
        if (!fs.existsSync(path.join(root, "cluster_token.txt"))) {
          throw new Error("A Klei cluster token is required at this server's private cluster_token.txt");
        }
        fs.mkdirSync(path.join(root, "Master"), { recursive: true, mode: 0o700 });
        fs.writeFileSync(path.join(root, "cluster.ini"),
          `[GAMEPLAY]\ngame_mode = survival\nmax_players = ${managedPlayerLimit(ctx)}\npause_when_empty = true\n\n[NETWORK]\ncluster_name = ${serverName(ctx, "PlayBound Dedicated")}\ncluster_intention = cooperative\nautosaver_enabled = true\n\n[MISC]\nconsole_enabled = true\n`,
          { mode: 0o600 });
        fs.writeFileSync(path.join(root, "Master", "server.ini"),
          `[NETWORK]\nserver_port = ${port}\n\n[SHARD]\nis_master = true\n\n[STEAM]\nmaster_server_port = ${port + 1}\nauthentication_port = ${port + 2}\n`,
          { mode: 0o600 });
      },
      args: (port, ctx) => [
        "-persistent_storage_root", serverDir("dont-starve-together-servers", ctx),
        "-conf_dir", "PlayBound", "-cluster", "Cluster_1", "-shard", "Master",
        "-port", String(port), "-players", String(managedPlayerLimit(ctx)),
        "-steam_master_server_port", String(port + 1),
        "-steam_authentication_port", String(port + 2),
      ],
    },

    barotrauma: {
      portStart: 27220,
      portEnd: 27239,
      portStride: 2,
      protocol: "udp",
      binaries: gameBin("barotrauma", ["DedicatedServer"]),
      resolveBinary: (candidates, ctx) => {
        if (!ctx || ctx.identityProfile==="barotrauma-unix-v1") return firstExisting(candidates);
        const runtime = path.join(serverDir("barotrauma-servers", ctx), "runtime", "DedicatedServer");
        if (fs.existsSync(runtime)) return runtime;
        return firstExisting(candidates);
      },
      cwd: (_port, ctx) => path.join(serverDir("barotrauma-servers", ctx), "runtime"),
      startupReadyTimeoutMs: 120_000,
      spawnEnv: (port,ctx)=>ctx?.identityProfile==="barotrauma-unix-v1"?{}:isolatedHomeEnv("barotrauma-servers")(port,ctx),
      prepareSpawn: async (port, ctx) => {
        const home = serverDir("barotrauma-servers", ctx);
        const runtime = path.join(home, "runtime");
        prepareBarotraumaRuntime(path.join(GAMES_ROOT, "barotrauma"), home);
        const steamClient = firstExisting(gameBin("barotrauma", ["linux64/steamclient.so", "steamclient.so"]));
        if (steamClient) {
          const sdk = path.join(home, ".steam", "sdk64");
          fs.mkdirSync(sdk, { recursive: true, mode: 0o700 });
          const link = path.join(sdk, "steamclient.so");
          if (!fs.existsSync(link)) fs.symlinkSync(steamClient, link);
        }
        const settings = path.join(runtime, "serversettings.xml");
        let xml = fs.existsSync(settings) ? fs.readFileSync(settings, "utf8") : "<serversettings />";
        for (const [key, value] of Object.entries({
          ServerName: serverName(ctx, "PlayBound Dedicated"), port, queryport: port + 1,
          MaxPlayers: Math.min(16, managedPlayerLimit(ctx)), IsPublic: "False", enableupnp: "false",
        })) {
          const attr = `${key}="${xmlValue(value)}"`;
          const pattern = new RegExp(`\\b${key}="[^"]*"`);
          xml = pattern.test(xml) ? xml.replace(pattern, attr) : xml.replace(/<serversettings\b/, `<serversettings ${attr}`);
        }
        fs.writeFileSync(settings, xml, { mode: 0o600 });
      },
      args: () => [],
    },

    trackmania: {
      portStart: 23520,
      portEnd: 23539,
      portStride: 2,
      protocol: "both",
      binaries: gameBin("trackmania", ["TrackmaniaServer"]),
      resolveBinary: (candidates, ctx) => {
        const shared = path.join(GAMES_ROOT, "trackmania/runtime/TrackmaniaServer");
        if (!ctx || ctx.identityProfile==="trackmania-unix-v1") return fs.existsSync(path.join(GAMES_ROOT, "trackmania/runtime")) ? firstExisting([shared]) : firstExisting(candidates);
        const directory = path.join(serverDir("trackmania-servers", ctx), "runtime");
        if (fs.existsSync(path.join(directory,"package"))) return firstExisting([path.join(directory,"package/TrackmaniaServer")]);
        const runtime = path.join(directory, "TrackmaniaServer");
        if (fs.existsSync(runtime)) return runtime;
        return fs.existsSync(path.join(GAMES_ROOT,"trackmania/runtime")) ? firstExisting([shared]) : firstExisting(candidates);
      },
      cwd: (_port, ctx) => path.join(serverDir("trackmania-servers", ctx), "runtime"),
      startupReadyTimeoutMs: 120_000,
      spawnEnv: (port,ctx)=>ctx?.identityProfile==="trackmania-unix-v1"?{}:isolatedHomeEnv("trackmania-servers")(port,ctx),
      prepareSpawn: async (port, ctx) => {
        const home = serverDir("trackmania-servers", ctx);
        const accountFile = path.join(home, "dedicated-account.json");
        if (!fs.existsSync(accountFile)) throw new Error("A Trackmania dedicated server account is required for this server");
        const account = JSON.parse(fs.readFileSync(accountFile, "utf8"));
        if (!account || typeof account.login !== "string" || !account.login || typeof account.password !== "string" || !account.password) {
          throw new Error("The Trackmania dedicated server account needs a login and password");
        }
        const runtime = path.join(home, "runtime");
        if (!fs.existsSync(runtime)) {
          const stage = path.join(home, `.runtime-${process.pid}`);
          if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true });
          if (fs.existsSync(path.join(GAMES_ROOT, "trackmania/runtime"))) {
            fs.mkdirSync(stage, {mode:0o700});
            fs.cpSync(path.join(GAMES_ROOT,"trackmania/UserData"),path.join(stage,"UserData"),{recursive:true});
            prepareTrackmaniaPackage(path.join(GAMES_ROOT,"trackmania"),stage);
          } else fs.cpSync(path.join(GAMES_ROOT, "trackmania"), stage, { recursive: true });
          fs.renameSync(stage, runtime);
        }
        if (fs.existsSync(path.join(GAMES_ROOT,"trackmania/runtime"))) prepareTrackmaniaPackage(path.join(GAMES_ROOT,"trackmania"),runtime);
        const template = path.join(runtime, "UserData", "Config", "dedicated_cfg.default.txt");
        let xml = fs.readFileSync(template, "utf8");
        const replaceTag = (section, tag, value) => {
          const block = new RegExp(`(<${section}>)[\\s\\S]*?(<\\/${section}>)`);
          xml = xml.replace(block, (whole) => whole.replace(
            new RegExp(`(<${tag}>)[\\s\\S]*?(<\\/${tag}>)`),
            (_value, open, close) => `${open}${xmlValue(value)}${close}`));
        };
        const rpcSecretFile = path.join(home, "xmlrpc-passwords.json");
        let rpcPasswords;
        if (fs.existsSync(rpcSecretFile)) rpcPasswords = JSON.parse(fs.readFileSync(rpcSecretFile, "utf8"));
        else {
          rpcPasswords = Object.fromEntries(["SuperAdmin", "Admin", "User"].map((name) => [name, randomBytes(24).toString("hex")]));
          fs.writeFileSync(rpcSecretFile, JSON.stringify(rpcPasswords), { mode: 0o600 });
        }
        xml = xml.replace(/(<authorization_levels>)[\s\S]*?(<\/authorization_levels>)/, (block) =>
          block.replace(/(<level>)[\s\S]*?(<\/level>)/g, (level) => {
            const name = level.match(/<name>([^<]+)<\/name>/)?.[1];
            return name && rpcPasswords[name]
              ? level.replace(/(<password>)[\s\S]*?(<\/password>)/, (_value, open, close) => `${open}${xmlValue(rpcPasswords[name])}${close}`)
              : level;
          }));
        xml = xml.replace(/(<masterserver_account>)[\s\S]*?(<\/masterserver_account>)/, (_whole, open, close) =>
          `${open}<login>${xmlValue(account.login)}</login><password>${xmlValue(account.password)}</password>${close}`);
        replaceTag("server_options", "max_players", managedPlayerLimit(ctx));
        replaceTag("system_config", "server_port", port);
        replaceTag("system_config", "xmlrpc_port", port + 1);
        replaceTag("server_options", "name", serverName(ctx, "PlayBound Dedicated"));
        replaceTag("server_options", "hide_server", 1);
        const config = path.join(runtime, "UserData", "Config", "dedicated_cfg.txt");
        fs.writeFileSync(config, xml, { mode: 0o600 });
      },
      args: () => ["/dedicated_cfg=dedicated_cfg.txt", "/game_settings=MatchSettings/example.txt", "/nodaemon"],
    },
  };
}
