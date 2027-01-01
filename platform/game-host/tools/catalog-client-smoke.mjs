// Real game client on a disposable Linux display. No rental or health writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { catalogTrials, catalogTrialsEnabled, isolatedNetwork } from "../catalogTrials.js";
import { queryRoomOccupancy } from "../playerQueries.js";
import { isLinuxPortBound } from "../portReadiness.js";

async function start(binary, args, env, cwd) {
  const child = spawn(binary, args, {
    cwd, stdio: ["pipe","ignore","ignore"],
    env: { PATH:"/usr/bin:/bin", SDL_AUDIODRIVER:"dummy", LIBGL_ALWAYS_SOFTWARE:"1", ...env },
  });
  child.stdin.on("error", () => {});
  await once(child, "spawn");
  return child;
}
const alive = child => child && child.exitCode === null && !child.signalCode;
async function stop(child) {
  if (!alive(child)) return;
  child.stdin.write("quit\n");
  for (const signal of ["SIGTERM","SIGKILL"]) {
    for (let i = 0; i < 90 && alive(child); i++) await sleep(100);
    if (!alive(child)) return;
    child.kill(signal);
  }
  if (alive(child)) await once(child,"exit");
  throw Error("Forced shutdown");
}

export async function verifyClient(gameSlug, managed) {
  assert.ok(catalogTrialsEnabled && isolatedNetwork() && process.env.DISPLAY, "Use isolated Linux staging under Xvfb");
  const nzp = gameSlug === "nazi-zombies-portable";
  const cube = gameSlug === "cube-2-sauerbraten";
  const cs2d = gameSlug === "cs2d";
  const urban = gameSlug === "urban-terror";
  const ut = gameSlug === "unreal-tournament-2004";
  assert.ok(cube || cs2d || urban || nzp || ut || ["srb2","dr-robotniks-ring-racers"].includes(gameSlug));
  const source = fs.realpathSync(path.join(process.env.GAME_HOST_GAMES_DIR, gameSlug));
  const root = fs.mkdtempSync("/tmp/pb-client-");
  const game = path.join(root, gameSlug);
  const home = path.join(root, "client");
  const recipe = catalogTrials(root)[gameSlug];
  const port = managed?.port ?? recipe.portStart;
  const maxPlayers = managed?.maxPlayers ?? (nzp ? 4 : 6);
  const room = { gameSlug, port, testSpawn: true, settings: {maxPlayers} };
  assert.ok(recipe.privateTrial && !recipe.startupTestBlocker?.());
  const samples = [];
  let departureSeconds;
  let client, server;

  function portsFree() {
    for (let p = port; p < port + recipe.portSpan; p++) {
      for (const protocol of ["udp","tcp"]) assert.ok(!isLinuxPortBound(p, protocol), "Busy port " + p);
    }
  }
  async function observe(players, consecutive) {
    const started = Date.now();
    let matches = 0;
    for (let i = 0; i < 75; i++) {
      await sleep(1000);
      assert.ok((managed || alive(server)) && (!players || alive(client)), "Early process exit");
      const count = managed ? await managed.read() : await queryRoomOccupancy(room).catch(() => null);
      if (!count && !samples.length) continue;
      assert.equal(count?.maxPlayers, maxPlayers, "Missing query or unexpected capacity");
      assert.ok([0,1].includes(count.players), "Unexpected occupancy");
      matches = count.players === players ? matches + 1 : 0;
      if (matches === consecutive) {
        if (client && !players) departureSeconds = Math.ceil((Date.now() - started) / 1000);
        samples.push(...Array(matches).fill(players));
        return;
      }
    }
    throw Error("Did not observe " + players + "/" + maxPlayers);
  }

  try {
    if (!managed) portsFree();
    // Keep input read-only. UT uses absolute per-process configs and a separate HOME.
    if (ut) fs.symlinkSync(source, game);
    else fs.cpSync(source, game, {recursive:true});
    fs.mkdirSync(home);
    if (!managed) await recipe.prepareSpawn?.(port, room);
    const binary = cs2d && !managed ? recipe.resolveBinary(recipe.binaries,room) : recipe.binaries[0];
    if (!managed) {
      server = await start(binary, recipe.args(port, room), recipe.spawnEnv(port, room), recipe.cwd(port, room));
      room.child = server;
    }
    await observe(0, 1);

    const endpoint = "127.0.0.1:" + port;
    let exe = binary;
    let args = ["-win","-noaudio","-nofork","-nodownload","-connect",endpoint,"+name","PBGuest"];
    if (cube) {
      exe = path.join(game, "usr/lib/cube2/cube2_client");
      args = ["-q" + home, "-k" + path.join(game, "usr/share/games/sauerbraten"), "-w640", "-h480",
        "-t", "-xconnect 127.0.0.1 " + port];
    } else if (cs2d) {
      exe = path.join(game, "CS2D");
      assert.ok(fs.lstatSync(exe).isFile(), "Expected a regular CS2D client");
      fs.chmodSync(exe, 0o700);
      args = ["-win","-nosfx","-noopenal","-nointro","-offline","-join",endpoint];
    } else if (nzp) {
      args = ["-window","-width","640","-height","480","-nosound","-ip","127.0.0.1",
        "-port",String(port),"+connect","127.0.0.1"];
    } else if (urban) {
      exe = path.join(game, "UrbanTerror43", "Quake3-UrT.x86_64");
      args = ["+set","fs_basepath",path.dirname(exe),"+set","fs_homepath",home,
        "+set","net_ip","127.0.0.1","+set","net_port",String(port + 1),
        "+set","r_fullscreen","0","+set","com_maxfps","60","+set","s_initsound","0","+set","name","PBGuest",
        "+connect",endpoint];
    } else if (ut) {
      exe = path.join(game,"System","UT2004");
      for (const file of ["Default.ini","DefUser.ini"]) {
        fs.copyFileSync(path.join(game,"System",file),path.join(home,file));
      }
      args = [endpoint + "?Name=PBGuest","-windowed","-nullrender","-nosound","-unattended",
        "-ini=" + home + "/Default.ini","-userini=" + home + "/DefUser.ini"];
    }
    client = await start(exe, args, {
      HOME:home, XDG_RUNTIME_DIR:home, DISPLAY:process.env.DISPLAY,
      XAUTHORITY:process.env.XAUTHORITY,
      LD_LIBRARY_PATH:cs2d ? game : ut ? path.dirname(exe) : path.join(game,"runtime"),
    }, cs2d ? game : recipe.cwd(port, room));
    // Urban Terror consumes a slot while its map is still rendering.
    // Keep sampling until the client can process a normal disconnect.
    await observe(1, urban ? 15 : 4);
    if (managed?.whileOccupied) {
      await managed.whileOccupied();
      await observe(1, 4);
    }
    if (cs2d) {
      // Exercise abrupt loss of this graphical client on the test display
      // and insist that the unmodified server notices the departure.
      const exited = once(client, "exit");
      assert.ok(client.kill("SIGKILL"));
      await exited;
    } else await stop(client);
    await observe(0, 1);
    if (managed) return { samples, departureSeconds };
    assert.ok(alive(server), "Server disappeared before shutdown");
    if (cs2d || cube) {
      // Match the dedicated smoke check. Neither server reads quit from stdin.
      const exited = once(server, "exit");
      assert.ok(server.kill("SIGTERM"));
      const timeout = setTimeout(() => server.kill("SIGKILL"), 4000);
      try { await exited; } finally { clearTimeout(timeout); }
      assert.ok(server.exitCode === 0 || server.signalCode === "SIGTERM");
    } else {
      await stop(server);
      assert.equal(server.exitCode, 0);
    }
    if (!managed) portsFree();
  } finally {
    try { await Promise.all([stop(client),stop(server)]); }
    finally {
      recipe.cleanupTestConfig?.();
      fs.rmSync(root,{force:true,recursive:true});
    }
  }
  console.log(JSON.stringify({gameSlug,privateOnly:true,maxPlayers,samples,departureSeconds,portsReleased:true}));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await verifyClient(process.argv[2]);
}
