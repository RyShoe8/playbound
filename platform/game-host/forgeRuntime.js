import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { control, readConfig, serve, forgeGames, roomPlan } from "./forgeControl.js";
import { privateSourceBinary } from "./customerIsolation.js";
import { recipes, resolveRecipe } from "./recipes.js";
import { installationKey, INSTALLATION_TARGETS } from "./installationTargets.js";

const directory = "/var/lib/playbound-forge";
const record = plan => path.join(directory, plan.communityServerId + ".checked");
const runtime = createHash("sha256");
for (const name of ["index.js", "forgeControl.js", "forgeRuntime.js", "recipes.js", "dedicatedRecipes.js", "customerIsolation.js"]) {
  runtime.update(fs.readFileSync(new URL(name, import.meta.url)));
}
const revision = runtime.digest("hex");

function context(plan) {
  return {...plan, managed:true, partyId:plan.communityServerId};
}

const gamesRoot = process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games";

// Soldier of Fortune creates a fresh launch script per room. Qualification
// follows the shared Platinum image across launches, independent of that script.
function binary(key, plan) {
  const source = forgeGames[key].sourceEngine;
  if (source) return path.join(gamesRoot, plan.gameSlug, source);
  const ctx = context(plan);
  return privateSourceBinary(plan.gameSlug, ctx) || resolveRecipe(plan.gameSlug, ctx)?.binary;
}

function identity(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile() || !stat.size) throw Error("Missing server package");
  return [fs.realpathSync(file), stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs, stat.mode];
}

export function stamp(key, plan, file, root = process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games") {
  // Wine opens the Windows image as data. Native servers and wrapper scripts
  // must be executable by the service account.
  fs.accessSync(file, /\.exe$/i.test(file) ? fs.constants.R_OK : fs.constants.X_OK);
  const target = installationKey(plan.gameSlug) ?? plan.gameSlug;
  const app = INSTALLATION_TARGETS[target]?.appId ?? forgeGames[key].depot?.appId;
  const manifest = app && path.join(root, target, "steamapps", "appmanifest_" + app + ".acf");
  let depot = null;
  if (manifest) {
    try { depot = identity(manifest); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  const assets = (forgeGames[key].requiredFiles ?? []).map(name => {
    const asset = path.join(root, target ?? plan.gameSlug, name);
    fs.accessSync(asset, fs.constants.R_OK);
    return identity(asset);
  });
  return createHash("sha256").update(JSON.stringify([
    revision, key, forgeGames[key], plan, identity(file), depot, assets,
  ])).digest("hex");
}

export function inventory(key) {
  const plan = roomPlan(key, {[key]:{players:6}});
  const pinned = privateSourceBinary(plan.gameSlug, context(plan));
  const candidates = pinned || forgeGames[key].sourceEngine ? [binary(key, plan)] : recipes[plan.gameSlug].binaries;
  let accessible = false;
  try {
    check(key, plan);
    accessible = true;
  } catch { /* The operator still needs the candidate paths. */ }
  return {key, candidates, accessible};
}

function check(key, plan) {
  return stamp(key, plan, binary(key, plan));
}

function assessment(key, config, inspect, evidence) {
  let plan, digest;
  try { plan = roomPlan(key, config); } catch { return {state:"invalid profile"}; }
  try { digest = inspect(key, plan); } catch { return {state:"package missing or inaccessible"}; }
  try {
    if (fs.readFileSync(evidence(plan), "utf8") !== digest) return {state:"qualification expired"};
  } catch (error) {
    return {state:error.code === "ENOENT" ? "qualification required" : "record inaccessible"};
  }
  const approved = config[key].approved === true && config[key].approvedBuild === digest;
  return {state:approved ? "ready" : "awaiting approval", digest};
}

export function readiness(key, config, inspect = check, evidence = record) {
  return assessment(key, config, inspect, evidence).state;
}

// The service uses KillMode=process. A stopped unit alone cannot establish
// that engines have stopped. Check persisted rooms as the service account.
export function requireIdle(root = directory) {
  for (const name of ["managed-rooms.json", "party-rooms.json"]) {
    const file = path.join(root,"state",name);
    const stat = fs.lstatSync(file,{throwIfNoEntry:false});
    if (!stat) continue;
    if (!stat.isFile() || stat.size > 1048576) throw Error("Invalid room registry");
    const rooms = JSON.parse(fs.readFileSync(file,"utf8"));
    if (!Array.isArray(rooms) || rooms.length) throw Error("Check outstanding rooms");
  }
}

export function report(config, inspect = check, evidence = record) {
  return Object.keys(forgeGames).map(key => ({
    key, state:Object.hasOwn(config,key)
      ? readiness(key,config,inspect,evidence) : "not configured",
  }));
}

export function unchanged(key, config, load = readConfig) {
  try { return isDeepStrictEqual(load()[key], config[key]); }
  catch { return false; }
}

export async function launchForge({ guard, ...callbacks }) {
  const config = readConfig();
  const qualification = process.argv[2] === "--forge-qualify";
  const keys = new Map(Object.keys(config).map(key => [roomPlan(key, config).communityServerId, key]));
  const qualifying = new Map();
  function allowed(id) {
    const key = keys.get(id);
    if (!key || !unchanged(key, config)) return false;
    if (!qualification) return readiness(key, config) === "ready";
    try { return qualifying.has(key) && qualifying.get(key) === check(key,roomPlan(key,config)); }
    catch { return false; }
  }
  guard(allowed);
  const session = control({
    ...callbacks, config, qualification, available: plan => allowed(plan.communityServerId),
  });
  if (!qualification) return serve(session.request);
  let failures = 0;
  for (const key of process.argv.length > 3 ? process.argv.slice(3) : Object.keys(config)) {
    const plan = roomPlan(key, config);
    let reason = "stop the active room before testing";
    try {
      if (callbacks.find(plan.communityServerId)) throw Error();
      reason = "cannot clear old record";
      const file = record(plan);
      fs.rmSync(file, { force:true });
      reason = "package missing or inaccessible";
      const before = check(key,plan);
      qualifying.set(key,before);
      reason = "inspect isolation and engine logs";
      await session.qualify(key);
      reason = "installation or profile changed";
      if (!allowed(plan.communityServerId)) throw Error();
      reason = "cannot save local record";
      fs.writeFileSync(file, before, { flag:"wx", mode:0o600 });
      console.log(key, "start, restart and stop passed");
    } catch {
      failures++;
      console.error(key, "qualification failed:", reason);
    } finally {
      qualifying.delete(key);
    }
  }
  process.exitCode = failures ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [, , operation, ...keys] = process.argv;
    if (operation === "--inventory") {
      console.log(JSON.stringify((keys.length ? keys : Object.keys(forgeGames)).map(inventory), null, 2));
    } else if (operation === "--profiles" && keys.length) {
      const profiles = Object.fromEntries(keys.map(key => [key, {players:6, approved:false}]));
      for (const key of keys) roomPlan(key, profiles);
      console.log(JSON.stringify(profiles, null, 2));
    } else if (operation === "--report" && !keys.length) {
      console.log(JSON.stringify(report(readConfig()),null,2));
    } else if (operation === "--maintenance") {
      requireIdle();
      const config = readConfig();
      for (const key of Object.keys(config)) roomPlan(key, config);
      const builds = {};
      for (const key of keys) {
        const result = assessment(key,config,check,record);
        if (!result.digest) throw Error();
        builds[key] = result.digest;
      }
      console.log(JSON.stringify(builds));
    } else if (operation === "--check") {
      const config = readConfig();
      const selected = keys.length ? keys : Object.keys(config);
      if (!selected.length) throw Error();
      for (const key of selected) {
        const state = readiness(key, config);
        console.log(Object.hasOwn(forgeGames,key) ? key : "Unknown game", state);
        if (state !== "ready") process.exitCode = 1;
      }
    } else throw Error();
  } catch {
    console.error("Check the profile keys and protected configuration. Check for outstanding rooms and current qualification. Use --inventory [KEY...], --profiles KEY..., --report or --check [KEY...].");
    process.exitCode = 1;
  }
}
