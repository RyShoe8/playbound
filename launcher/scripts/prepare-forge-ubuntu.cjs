"use strict";
// Reuse the checked provisioning source. No pairing information goes into the download.
const fs = require("node:fs");
const path = require("node:path");
const { bootstrap, checkedSetup } = require("../services/selfHosted/remote");
const target = path.resolve(
  __dirname,
  "../../platform/src/lib/selfHosted/ubuntuSetup.json",
);
const setup = [
  "#!/bin/bash",
  "set -euo pipefail",
  "echo 'PlayBound Forge installs OpenArena, Teeworlds, Luanti (Minetest Game), OpenRA and its supported editions, OpenHV, OpenE2140, Hedgewars, Freeciv, AssaultCube, SuperTuxKart, The Battle for Wesnoth, YSoccer, Mindustry, BZFlag, OpenTTD, DDNet and two services on Ubuntu 24.04 x64.'",
  "read -rp 'Type yes to install: ' consent",
  'test "$consent" = yes',
  checkedSetup(bootstrap(), true),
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
