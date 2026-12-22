// Standalone desktop export. No npm packages or PlayBound account required.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

const catalog = /* REVIEWED_DEPOTS */ null;

function checkedFile(root, name) {
  let file = root;
  for (const part of name.split("/")) {
    file = path.join(file, part);
    if (fs.lstatSync(file).isSymbolicLink()) throw Error("Unexpected link");
  }
  const info = fs.statSync(file);
  if (!info.isFile() || !info.size) throw Error("Missing file");
  return file;
}

function inspect(root, {app, required}) {
  const file = checkedFile(root, "steamapps/appmanifest_" + app + ".acf");
  if (fs.statSync(file).size > 1048576) throw Error("Invalid manifest");
  const manifest = fs.readFileSync(file, "utf8");
  const value = key => manifest.match(new RegExp('"' + key + '"\\s+"([^"\\r\\n]*)"', 'i'))?.[1];
  const build = value("buildid");
  if (value("appid") !== String(app) || value("StateFlags") !== "4" ||
      !/^[1-9][0-9]*$/.test(build ?? "") || !["public", "", undefined].includes(value("BetaKey")))
    throw Error("Invalid public build");
  for (const name of required) checkedFile(root, name);
  return build;
}

export async function download(exe, destination, games, run = promisify(execFile)) {
  const ids = [...new Set(games)];
  if (!ids.length || ids.some(id => !Object.hasOwn(catalog,id)))
    throw Error("Choose games from --list.");
  const root = path.resolve(destination);
  if (!(process.platform === "win32" ? /^[A-Za-z]:\\[A-Za-z0-9._\\-]+$/ : /^\/[A-Za-z0-9._/-]+$/).test(root))
    throw Error("Use a local destination without spaces.");
  const executable = fs.realpathSync(exe);
  fs.mkdirSync(root, {mode:0o700});
  const results = [];
  for (const game of ids) {
    const profile = catalog[game];
    const {app,key} = profile;
    const temp = path.join(root,".partial-" + key);
    let failure = "download failed";
    console.log("Downloading", profile.platform, "server", game, app);
    try {
      fs.mkdirSync(temp,{mode:0o700});
      const {stdout} = await run(executable, ["+@ShutdownOnFailedCommand","1",
        "+@NoPromptForPassword","1","+@sSteamCmdForcePlatformType",profile.platform,
        "+force_install_dir",temp,"+login","anonymous","+app_update",String(app),"validate","+quit"],
        {cwd:path.dirname(executable),timeout:14400000,maxBuffer:32*1024*1024});
      if (!["fully installed","already up to date"].some(s=>stdout.includes("Success! App '" + app + "' " + s + ".")))
        throw Error();
      failure = "Server package check failed";
      const buildId = inspect(temp,profile);
      fs.renameSync(temp,path.join(root,key));
      results.push({game,app,buildId});
      console.log(game, "staged build", buildId);
    } catch {
      results.push({game,app,failure});
      console.error(game,failure);
    }
    // A shared report never needs raw logs, account data or local paths.
    fs.writeFileSync(path.join(root,"report.json"), JSON.stringify(results,null,2)+"\n",{mode:0o600});
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [operation,exe,destination,...games] = process.argv.slice(2);
  try {
    if (!catalog) throw Error("Generate the desktop helper with stage-forge-steam.mjs --desktop FILE.");
    if (operation === "--list" && !exe) {
      for (const [game,{app}] of Object.entries(catalog)) console.log(game,app);
    } else if (operation === "--download" && exe && destination && games.length) {
      if (process.getuid?.() === 0 || !path.isAbsolute(exe) ||
          !/^steamcmd(\.exe|\.sh)?$/i.test(path.basename(exe)))
        throw Error("Use an unprivileged account and the full path to SteamCMD.");
      const rows = await download(exe,destination,games[0]==="--all" && games.length===1 ? Object.keys(catalog) : games);
      if (rows.some(row=>row.failure)) process.exitCode=1;
    } else throw Error("Use --list or --download STEAMCMD NEW_DIRECTORY GAME [GAME ...] or --all in place of games.");
  } catch (error) {
    console.error(error.code ? "Check SteamCMD, free space and the new destination." : error.message);
    process.exitCode=2;
  }
}
