// Prepare clean depots on the operator's Ubuntu machine. Never update the
// installed games tree, use account credentials, or change qualification.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { forgeGames } from "../forgeControl.js";
import { steamBuild, forgeTargets } from "./inspect-forge-staging.mjs";
import { installationKey } from "../installationTargets.js";

export const depots = new Map();
for (const [game, {recipe}] of Object.entries(forgeGames)) {
  const key = installationKey(recipe) ?? recipe;
  const app = forgeTargets[key]?.appId;
  if (Number.isSafeInteger(app) && app > 0) depots.set(game, {key, app, platform:forgeTargets[key].platform ?? "linux"});
}

async function steam(args, cwd) {
  const {stdout} = await promisify(execFile)("/usr/games/steamcmd", args, {
    cwd, timeout: 4 * 60 * 60 * 1000, maxBuffer: 32 * 1024 * 1024,
  });
  return stdout;
}

export async function stage(destination, games, run = steam) {
  const root = path.resolve(destination);
  const selected = [...new Set(games)];
  if (!selected.length || selected.some(game => !depots.has(game)))
    throw Error("Select exact private game keys from --list.");
  const local = process.platform==="win32" ? /^[A-Za-z]:\\[A-Za-z0-9._\\-]+$/ : /^\/[a-zA-Z0-9._/-]+$/;
  if (!local.test(root) ||
      fs.realpathSync(path.dirname(root)) !== path.dirname(root))
    throw Error("Choose a new local staging directory without spaces or links.");
  // Require a fresh batch so a partial transfer cannot displace an earlier one.
  fs.mkdirSync(root, {mode: 0o700});
  const results = [];
  for (const game of selected) {
    const {key, app, platform} = depots.get(game);
    const temp = path.join(root, ".partial-" + key);
    let failure = "download failed";
    try {
      fs.mkdirSync(temp, {mode: 0o700});
      const output = await run(["+force_install_dir",temp,"+@sSteamCmdForcePlatformType",platform,"+login","anonymous",
        "+app_update",String(app),"validate","+quit"], root);
      if (!output.includes(`Success! App '${app}' fully installed.`) &&
          !output.includes(`Success! App '${app}' already up to date.`)) throw Error();
      failure = "package check failed";
      const buildId = steamBuild(temp,key);
      fs.renameSync(temp,path.join(root,key));
      results.push({game,app,buildId});
    } catch {
      results.push({game,app,failure});
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , operation, destination, ...games] = process.argv;
  try {
    if (operation === "--list" && !destination) {
      for (const [game,{app}] of depots) console.log(game,app);
    } else if (operation === "--desktop" && destination && !games.length) {
      const template = fs.readFileSync(new URL("./desktop-steam.mjs",import.meta.url),"utf8");
      const entries = Object.fromEntries([...depots].map(([game,{key,app}]) => {
        const target = forgeTargets[key];
        return [game,{key,app,platform:target.platform ?? "linux",required:[...target.binaries,...(target.files ?? [])]}];
      }));
      fs.writeFileSync(destination,template.replace("/* REVIEWED_DEPOTS */ null",JSON.stringify(entries,null,2)),
        {flag:"wx",mode:0o600});
    } else if (operation === "--download" && destination && games.length) {
      if (process.platform !== "linux" || process.arch !== "x64" || process.getuid() === 0)
        throw Error("Use a non-root Ubuntu x64 staging account.");
      fs.accessSync("/usr/games/steamcmd",fs.constants.X_OK);
      for (const result of await stage(destination,games)) {
        console.log(result.game,result.failure ?? "staged public build " + result.buildId);
        if (result.failure) process.exitCode=1;
      }
    } else throw Error("Use --list, --desktop FILE.mjs or --download NEW_DIRECTORY KEY [KEY ...].");
  } catch (error) {
    console.error(error.code ? "Check SteamCMD and the new staging location." : error.message);
    process.exitCode=1;
  }
}
