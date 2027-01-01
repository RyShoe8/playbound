// Real game client on a disposable Linux display. No rental or health writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { catalogTrials, catalogTrialsEnabled, isolatedNetwork } from "../catalogTrials.js";
import { queryRoomOccupancy } from "../playerQueries.js";
import { isLinuxPortBound } from "../portReadiness.js";

const gameSlug = process.argv[2];
assert.ok(catalogTrialsEnabled && isolatedNetwork() && process.env.DISPLAY, "Use isolated Linux staging under Xvfb");
const nzp = gameSlug === "nazi-zombies-portable";
const cs2d = gameSlug === "cs2d";
const urban = gameSlug === "urban-terror";
const ut = gameSlug === "unreal-tournament-2004";
assert.ok(cs2d || urban || nzp || ut || ["srb2","dr-robotniks-ring-racers"].includes(gameSlug));
const source = fs.realpathSync(path.join(process.env.GAME_HOST_GAMES_DIR, gameSlug));
const root = fs.mkdtempSync("/tmp/pb-client-");
const game = path.join(root, gameSlug);
const home = path.join(root, "client");
const recipe = catalogTrials(root)[gameSlug];
const port = recipe.portStart;
const maxPlayers = nzp ? 4 : 6;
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
async function start(binary, args, env, cwd = recipe.cwd(port, room)) {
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
    for (let i = 0; i < 30 && alive(child); i++) await sleep(100);
    if (!alive(child)) return;
    child.kill(signal);
  }
  if (alive(child)) await once(child,"exit");
  throw Error("Forced shutdown");
}
async function observe(players, consecutive) {
  const started = Date.now();
  let matches = 0;
  for (let i = 0; i < 75; i++) {
    await sleep(1000);
    assert.ok(alive(server) && (!players || alive(client)), "Early process exit");
    const count = await queryRoomOccupancy(room).catch(() => null);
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
  portsFree();
  // Keep input read-only. UT uses absolute per-process configs and a separate HOME.
  if (ut) fs.symlinkSync(source, game);
  else fs.cpSync(source, game, {recursive:true});
  fs.mkdirSync(home);
  await recipe.prepareSpawn?.(port, room);
  const binary = cs2d ? recipe.resolveBinary(recipe.binaries,room) : recipe.binaries[0];
  server = await start(binary, recipe.args(port, room), recipe.spawnEnv(port, room));
  room.child = server;
  await observe(0, 1);

  const endpoint = "127.0.0.1:" + port;
  let exe = binary;
  let args = ["-win","-noaudio","-nofork","-nodownload","-connect",endpoint,"+name","PBGuest"];
  if (cs2d) {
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
      "+set","r_fullscreen","0","+set","s_initsound","0","+set","name","PBGuest",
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
  }, cs2d ? game : undefined);
  await observe(1, 4);
  if (cs2d) {
    // The graphical client has no stdin console. Exercise loss of the client
    // process and insist that the unmodified server notices the departure.
    const exited = once(client, "exit");
    assert.ok(client.kill("SIGKILL"));
    await exited;
  } else await stop(client);
  await observe(0, 1);
  assert.ok(alive(server), "Server disappeared before shutdown");
  if (cs2d) {
    // Match the dedicated smoke check. CS2D does not read quit from stdin.
    const exited = once(server, "exit");
    assert.ok(server.kill("SIGTERM"));
    const timeout = setTimeout(() => server.kill("SIGKILL"), 4000);
    try { await exited; } finally { clearTimeout(timeout); }
    assert.ok(server.exitCode === 0 || server.signalCode === "SIGTERM");
  } else {
    await stop(server);
    assert.equal(server.exitCode, 0);
  }
  portsFree();
} finally {
  try { await Promise.all([stop(client),stop(server)]); }
  finally {
    recipe.cleanupTestConfig?.();
    fs.rmSync(root,{force:true,recursive:true});
  }
}
console.log(JSON.stringify({gameSlug,privateOnly:true,maxPlayers,samples,departureSeconds,portsReleased:true}));
