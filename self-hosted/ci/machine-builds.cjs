"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const root = path.resolve(__dirname,"../..");
const host = "launcher/services/selfHosted/";
const agent = "self-hosted/windows/";
const {valid,release} = require("../../launcher/services/selfHosted/forge");

// Only compare like-for-like clean installations. Normalize Git's CRLF
// conversion so a Windows checkout describes the same source as Linux.
function digest(files) {
  const hash = createHash("sha256");
  for (const file of [...files,"self-hosted/ci/rooms.cjs","self-hosted/ci/machine-builds.cjs",
    ".github/workflows/self-hosted-qualification.yml",host+"games.json"].sort()) {
    hash.update(file+"\0"+fs.readFileSync(path.join(root,file),"utf8").replaceAll("\r\n","\n")+"\0");
  }
  return hash.digest("hex");
}

function builds() {
  return {
    windowsImports: valid(release) && require("../../launcher/services/selfHosted/forgeCatalog").matchesCatalog(release) ? release.ownerProfiles ?? [] : [],
    windowsSigned: valid(release) && require("../../launcher/services/selfHosted/forgeCatalog").matchesCatalog(release),
    ubuntu: digest(["self-hosted/ci/ubuntu.sh", ...["agent.py","connector.py","remote.js","extra-games.sh","forgeGames.json"].map(f=>host+f)]),
    windows: digest(["self-hosted/ci/windows.ps1","self-hosted/ci/stage-signed-forge.ps1",host+"forge.js",
      ...fs.readdirSync(path.join(root,agent)).filter(f=>/\.(cs|csproj)$/.test(f)).map(f=>agent+f),
      ...["forgeGames.json","gamePorts.js","nativePackage.js","forgeCatalog.js","windowsServers.js","windowsJava.json","windowsNative.json","windowsStrategy.json","forgeRelease.json"].map(f=>host+f)]),
  };
}
const target = path.join(root,"platform/src/lib/selfHosted/machineBuilds.json");
if(require.main===module)fs.writeFileSync(target, JSON.stringify(builds(),null,2)+"\n");
module.exports = {builds,target};
