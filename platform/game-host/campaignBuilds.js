import fs from "node:fs";
import {verifyMindustryInstallation} from "./mindustryUpdates.js";
import path from "node:path";
import {duelBuilds} from "./campaignDuels.js";
import {coldLayout,coldMaster} from "./coldMasterCache.js";
import {verifyEtlegacyInstallation} from "./etlegacyUpdates.js";
import {verifyOpenRAInstallation} from "./openraUpdates.js";
import {verifyOpenHVInstallation} from "./openhvUpdates.js";

const checks = {
  mindustry:verifyMindustryInstallation,
  // Health only reads the package version. Verify all binaries after any
  // cold restore and before preparing the actual scenario.
  factorio(dir){
    const info=JSON.parse(fs.readFileSync(path.join(dir,"data/base/info.json"),"utf8"));
    const stamp=JSON.parse(fs.readFileSync(path.join(dir,".pb-factorio-release.json"),"utf8"));
    if(info.version!==stamp.buildId||!fs.existsSync(path.join(dir,"bin/x64/factorio")))throw Error("No matching Factorio package");
    return stamp;
  },
  openra: verifyOpenRAInstallation,
  openhv: verifyOpenHVInstallation,
  "wolfenstein-enemy-territory": verifyEtlegacyInstallation,
  ...duelBuilds,
};

// Use the same package verifiers as prepareMission. Never start an engine
// or fetch a cold archive just to populate the health response. An archived
// game reports the build in its storage record. Starting a room restores the
// files, and prepareMission still refuses any that differ.
const archivedBuild = (root, slug) => (coldMaster(root, slug) ?? coldLayout(root, slug))?.build ?? null;
export function installedCampaignBuilds(root = process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games", verify = checks, archived = archivedBuild) {
  return Object.fromEntries(Object.entries(verify).map(([slug, inspect]) => {
    try {
      return [slug, inspect(path.join(root, slug)).buildId];
    } catch {
      return [slug, archived(root, slug)];
    }
  }));
}
