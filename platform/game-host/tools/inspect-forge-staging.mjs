// Read-only inventory of a staging tree. Never resolve a fallback from the
// operator's PATH or installed games. Runtime checks belong on the test host.
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { recipes } from "../recipes.js";
import { privateSourceBinary } from "../customerIsolation.js";
import { forgeGames, roomPlan } from "../forgeControl.js";
import { INSTALLATION_TARGETS, installationKey, verifyInstallation, verifySteamFiles } from "../installationTargets.js";
import { REVIEWED_JAVA } from "../reviewedJavaUpdates.js";
import { verifyEtlegacyInstallation } from "../etlegacyUpdates.js";
import { verifyOpenMohaaInstallation } from "../openmohaaUpdates.js";

function engines(id) {
  if (forgeGames[id].sourceEngine) return [forgeGames[id].sourceEngine];
  const plan = roomPlan(id, { [id]: { players: 6 } });
  const slug = plan.gameSlug;
  const pinned = privateSourceBinary(slug, { ...plan, managed: true });
  const base = pinned ? "/usr/local/libexec/playbound-isolated-" + slug + "-data-v1"
    : path.join(process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games", slug);
  return [...new Set((pinned ? [pinned] : recipes[slug].binaries)
    .map(file => path.relative(base, file))
    .filter(name => name && !path.isAbsolute(name) && !name.split(path.sep).includes(".."))
    // Package paths are published in the admin catalog, so keep them the same on Windows.
    .map(name => name.split(path.sep).join("/")))];
}

function regular(folder, name) {
  const file = path.join(folder, name);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || !stat.size || fs.realpathSync(file) !== file) throw Error("Invalid file");
  fs.accessSync(file, fs.constants.R_OK);
  return { file, stat };
}

function engineStatus(folder, paths) {
  // An invalid higher-priority launcher must not be hidden by a fallback.
  for (const name of paths) {
    try {
      const { file } = regular(folder, name);
      if (!/\.exe$/i.test(name)) fs.accessSync(file, fs.constants.X_OK);
      return "Engine file only: " + name;
    } catch (error) {
      if (error.code !== "ENOENT") throw Error("Invalid or inaccessible engine: " + name);
    }
  }
  throw Error("Missing engine file");
}

function jarStatus(folder, key) {
  const profile = REVIEWED_JAVA[key];
  const { file, stat } = regular(folder, profile.jar);
  const matches = profile.versions.filter(v => v.bytes === stat.size);
  if (!matches.length) throw Error("Unexpected JAR size");
  const digest = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  if (!matches.some(v => v.sha256 === digest)) throw Error("Unexpected JAR checksum");
  return "Reviewed JAR checksum matched";
}

// These native verifiers accept an injected dependency probe. Only check
// file identities and headers here. Never launch ldd against staged files.
function skipLibraries(command) {
  if (command !== "/usr/bin/ldd") throw Error("Unexpected runtime probe");
  return "";
}

export const forgeTargets = {...INSTALLATION_TARGETS};
for (const {recipe, depot} of Object.values(forgeGames)) {
  if (!depot) continue;
  if (Object.hasOwn(forgeTargets, recipe)) throw Error("Duplicate download target " + recipe);
  const native = depot.platform === "linux";
  forgeTargets[recipe] = {appId:depot.appId, platform:depot.platform,
    binaries:native ? [depot.engine] : [], files:native ? [] : [depot.engine]};
}

export function steamBuild(folder, key) {
  const target = forgeTargets[key];
  if (!fs.lstatSync(folder).isDirectory()) throw Error("Invalid package directory");
  const metadata = path.join(folder, "steamapps");
  if (!fs.lstatSync(metadata).isDirectory()) throw Error("Invalid metadata directory");
  const manifest = fs.lstatSync(path.join(metadata, "appmanifest_" + target.appId + ".acf"));
  if (!manifest.isFile() || manifest.size > 1048576) throw Error("Invalid manifest");
  const {buildId, branch} = verifySteamFiles(folder,target);
  if (!/^[1-9][0-9]{0,19}$/.test(buildId) || (branch && branch !== "public")) throw Error("Unexpected branch");
  for (const name of [...target.binaries, ...(target.files ?? [])]) {
    if (!fs.statSync(path.join(folder,name)).size) throw Error("Empty required file");
  }
  return buildId;
}

export function inspectOptional(root, id) {
  const slug = forgeGames[id].recipe;
  const key = installationKey(slug) ?? slug;
  const target = forgeTargets[key];
  const paths = target ? [] : engines(id);
  if (!target && !paths.length) throw Error("No staging paths for " + id);
  const required = forgeGames[id].requiredFiles ?? [];
  const result = { id, directory: key, paths, required, status: "", checked: false };
  if (!root) return result;
  try {
    const folder = path.join(fs.realpathSync(root), key);
    if (!fs.lstatSync(folder).isDirectory()) throw Error("Invalid package directory");
    for (const name of required) {
      try { regular(folder, name); }
      catch { return { ...result, status: "Missing or invalid game data: " + name }; }
    }
    if (target?.appId) {
      result.status = "Files checked for build " + steamBuild(folder, key);
    } else switch (target?.strategy) {
      case undefined:
        result.status = engineStatus(folder, paths);
        if (required.length) result.status = "Engine and required files present: " + result.status.split(": ")[1];
        break;
      case "reviewed-java":
        result.status = jarStatus(folder, key);
        break;
      case "reviewed-etlegacy-package":
      case "reviewed-openmohaa-package": {
        const verify = target.strategy === "reviewed-etlegacy-package"
          ? verifyEtlegacyInstallation : verifyOpenMohaaInstallation;
        const { buildId } = verify(folder, { command: skipLibraries });
        result.status = "Reviewed native files checked for " + buildId;
        break;
      }
      case "paired-runtime":
      case "coordinated-open-fortress":
      case "reviewed-component":
      case "reviewed-hx-package": {
        const { buildId } = verifyInstallation(folder, key, { metadataOnly: true });
        result.status = (target.strategy === "paired-runtime" || target.strategy === "coordinated-open-fortress"
          ? "Local verification record checked for " : "Reviewed component checked for ") + buildId;
        break;
      }
      default:
        throw Error("Manual inspection required");
    }
    result.checked = true;
  } catch (error) {
    result.status = error.code === "ENOENT" ? "Missing package files" :
      /^(Invalid or inaccessible engine: |Missing engine file$|Manual inspection required$)/.test(error.message)
        ? error.message : "Package check failed";
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , root, ...ids] = process.argv;
  if (!root || !fs.lstatSync(root, {throwIfNoEntry:false})?.isDirectory() ||
      ids.some(id => !Object.hasOwn(forgeGames, id))) {
    console.error("Usage: node tools/inspect-forge-staging.mjs DIRECTORY [GAME_ID ...]");
    process.exitCode = 2;
  } else {
    const rows = [...new Set(ids.length ? ids : Object.keys(forgeGames))].map(id => inspectOptional(root, id));
    console.log(JSON.stringify(rows, null, 2));
    if (rows.some(row => !row.checked)) process.exitCode = 1;
  }
}
