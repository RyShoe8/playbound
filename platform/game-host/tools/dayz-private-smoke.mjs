// Operator-only, in a private network namespace with a read-only Steam depot.
// Does not enroll rooms, install content, or contact a public Steam server.
// From the deployed game-host folder run this with an absolute, readable
// DAYZ_ROOT pointing at a clean, licensed SteamCMD install of tool 223350.
//
// systemd-run --pipe --wait --collect --uid=playbound --working-directory="$PWD" \
//   -p PrivateNetwork=yes -p PrivateTmp=yes -p ProtectSystem=strict \
//   -p NoNewPrivileges=yes -E PB_PRIVATE_DAYZ=1 \
//   /usr/bin/node tools/dayz-private-smoke.mjs "$DAYZ_ROOT"
//
// Both empty-room checks must pass. A human join, an occupied query, recovery
// of a saved world and approval for hosting are still required separately.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { queryA2sOccupancy } from "../a2sQuery.js";
import { verifyInstallation } from "../installationTargets.js";

const mission = "dayzOffline.chernarusplus";
const port = 2301, queryPort = 2305;

export function checkDayzDepot(dir) {
  const root = fs.realpathSync(dir);
  const build = verifyInstallation(root, "dayz");
  for (const item of ["DayZServer", "mpmissions/" + mission + "/init.c", "mpmissions/" + mission + "/db/types.xml"]) {
    const file = path.join(root, item);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size === 0 || fs.realpathSync(file) !== file) throw Error("Expected stock DayZ server and mission files");
  }
  return build;
}

export function prepareDayzRoom(home, slots) {
  // These two test sizes are not a public capacity limit.
  if (![6, 12].includes(slots) || !path.isAbsolute(home) || fs.realpathSync(path.dirname(home)) !== path.dirname(home))
    throw Error("Expected a fresh private DayZ staging path and test size");
  fs.mkdirSync(home, {mode:0o700});
  for (const name of ["profiles","storage"]) fs.mkdirSync(path.join(home,name), {mode:0o700});
  const config = path.join(home,"serverDZ.cfg");
  fs.writeFileSync(config, [
    'hostname = "PlayBound private test";',
    'password = "' + randomBytes(16).toString("hex") + '";',
    'passwordAdmin = "' + randomBytes(24).toString("hex") + '";',
    "maxPlayers = " + slots + ";",
    "steamQueryPort = " + queryPort + ";",
    "verifySignatures = 2;", "forceSameBuild = 1;",
    "instanceId = 1;", "storageAutoFix = 0;",
    "adminLogPlayerList = 1;",
    'class Missions { class DayZ { template = "' + mission + '"; }; };',
    "",
  ].join("\n"), {flag:"wx",mode:0o600});
  return ["-config="+config, "-port="+port, "-profiles="+path.join(home,"profiles"),
    "-storage="+path.join(home,"storage"), "-BEpath=battleye", "-adminlog", "-dologs"];
}

export async function dayzStatus(slots, query = queryA2sOccupancy) {
  // The info packet describes the game, not the 223350 server distribution.
  const answer = await query(queryPort, {appId:221100});
  if (!answer || answer.maxPlayers !== slots || answer.bots !== 0 || answer.players !== 0) return null;
  return answer;
}

async function testRoom(dir, home, slots) {
  const args = prepareDayzRoom(home,slots);
  const child = spawn(path.join(dir,"DayZServer"),args,{
    cwd:dir, stdio:"ignore", env:{HOME:home, LANG:"C.UTF-8", PATH:"/usr/bin:/bin", LD_LIBRARY_PATH:dir},
  });
  let ended = false;
  const closed = new Promise(resolve=>{
    child.once("error",()=>{ended=true;resolve(false);});
    child.once("close",(code,signal)=>{ended=true;resolve(code===0 || signal==="SIGINT");});
  });
  try {
    const deadline = Date.now()+120000;
    while (!ended && Date.now()<deadline) {
      if (await dayzStatus(slots) && !ended) {
        await wait(1500);
        const status = await dayzStatus(slots);
        if (status && !ended) return status;
      }
      await wait(1000);
    }
    throw Error("Private DayZ server did not answer two matching empty queries");
  } finally {
    if (!ended) child.kill("SIGINT");
    const stopped = await Promise.race([closed,wait(30000,false,{ref:false})]);
    if (!ended) {
      child.kill("SIGKILL");
      await closed;
    }
    if (!stopped) throw Error("DayZ staging did not stop cleanly");
  }
}

async function smoke(depot) {
  if (process.platform !== "linux" || process.getuid()===0 || process.env.PB_PRIVATE_DAYZ !== "1" ||
      !Object.values(os.networkInterfaces()).flat().every(iface=>iface.internal))
    throw Error("Run unprivileged in a private network namespace");
  const dir = fs.realpathSync(depot);
  const build = checkDayzDepot(dir);
  for(const name of ["", "DayZServer", "mpmissions", "mpmissions/"+mission]) {
    try { fs.accessSync(path.join(dir,name),fs.constants.W_OK); }
    catch (error) { if (["EROFS","EACCES"].includes(error.code)) continue; throw error; }
    throw Error("Mount the DayZ depot read-only before running this check");
  }
  const root = fs.mkdtempSync("/tmp/playbound-dayz-");
  try {
    const tests=[];
    for (const size of [6,12]) {
      if(await queryA2sOccupancy(queryPort,{anyApp:true})) throw Error("DayZ query port is already in use");
      tests.push(await testRoom(dir,path.join(root,String(size)),size));
    }
    console.log(JSON.stringify({buildId:build.buildId, mission, tests, enrolled:false}));
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  smoke(process.argv[2]).catch(error=>{ console.error(error.message);process.exitCode=1; });
}
