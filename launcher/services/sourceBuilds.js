"use strict";
// The projects document local builds, not universal downloadable binaries.
// Only inspect the folder chosen in Locate, never search PATH for "run".
const fs = require("node:fs/promises");
const path = require("node:path");
const instructions = Object.freeze({
  openage:"https://github.com/SFTtech/openage/blob/v0.6.0/doc/building.md",
  carnage3d:"https://github.com/codenamecpp/carnage3d/blob/test_4/README.md",
});
function applies(slug,entry,platform=process.platform) {
  if (!Object.hasOwn(instructions,slug) || !["win32","linux","darwin"].includes(platform) ||
      entry?.kind!=="external" || entry.steamAppId || (entry.editionSlug && entry.editionSlug!=="official")) return false;
  return slug==="openage" ? entry.url===instructions.openage :
    platform!=="win32" && entry.url==="https://github.com/codenamecpp/carnage3d/releases/tag/test_4";
}

async function regular(file,executable=false) {
  const stat=await fs.lstat(file).catch(()=>null);
  if(!stat?.isFile() || !stat.size || stat.isSymbolicLink()) return false;
  if(executable) await fs.access(file,fs.constants.X_OK);
  return true;
}
async function locate(slug,selected,platform=process.platform) {
  if(!path.isAbsolute(selected) || !Object.hasOwn(instructions,slug)) throw Error("Select the project folder.");
  const open=slug==="openage";
  const folder=open && platform!=="win32"?"bin":"build";
  const root=path.basename(selected)===folder ? path.dirname(selected):selected;
  const binary=path.join(root,folder,open?(platform==="win32"?"run.exe":"run"):"carnage3d");
  if(!await regular(path.join(root,"CMakeLists.txt")) ||
      !await regular(path.join(root,open?"openage":"gamedata",open?"__init__.py":"config/sys_config.json.default")) ||
      !await regular(binary,true))
    throw Error("Select the compiled project folder containing "+path.relative(root,binary)+".");
  if(!open && !await regular(path.join(root,"gamedata","config","sys_config.json")))
    throw Error("Configure gta_gamedata_location in gamedata/config/sys_config.json with your GTA 1 game data first.");
  return {exe:binary,dir:path.dirname(binary),launchArgs:open && platform!=="win32"?["main"]:[]};
}
module.exports={applies,locate,instructions};
