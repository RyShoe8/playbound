"use strict";
// Reuse the checked provisioning source. No pairing information goes into the download.
const fs = require("node:fs");
const path = require("node:path");
const { bootstrap, checkedSetup } = require("../services/selfHosted/remote");
const target = path.resolve(
  __dirname,
  "../../platform/src/lib/selfHosted/ubuntuSetup.json",
);
const packages = Object.values(require("../services/selfHosted/games.json")).concat(
  Object.values(require("../services/selfHosted/forgeGames.json")).filter(game => game.ubuntuBundle),
);
const titles = list => list.map(game => game.title).join(", ").replaceAll("'", "'\\''");
const setup = [
  "#!/bin/bash",
  "set -euo pipefail",
  "echo 'PlayBound Forge installs two services and these game packages on Ubuntu 24.04 x64. Optional downloads can take several GB.'",
  "echo '" + titles(packages.filter(game => !game.requiresData)) + "'",
  "echo 'These games also need your own original files before they can run. " +
    titles(packages.filter(game => game.requiresData)) + "'",
  "echo 'Steam games such as Valheim, Rust and Satisfactory download from Steam when you first start them. Renegade X and Firestorm download from Totem Arts and GitHub, and Renegade X also uses DirectX files from Microsoft. Games made for Windows run through Wine. Typing yes also accepts the Steam Subscriber Agreement for SteamCMD: https://store.steampowered.com/subscriber_agreement'",
  "read -rp 'Type yes to install: ' consent",
  'test "$consent" = yes',
  checkedSetup(bootstrap(true), true),
  "echo 'Return to My Servers in PlayBound to pair this machine.'",
  "",
].join("\n");
if (require.main === module)
  fs.writeFileSync(target, JSON.stringify(setup.split("\n"), null, 2) + "\n");
const bundle=require("../services/selfHosted/cloudBoot").ubuntuBundle();
const artifact=path.resolve(__dirname,"../../platform/public/hosting/agents",bundle.file);
if(require.main===module){
 fs.mkdirSync(path.dirname(artifact),{recursive:true});
 fs.writeFileSync(artifact,bundle.script);
}
module.exports = { setup, target, artifact };
