"use strict";
// Operator check. Observe two local states and restore into a scratch folder.
// Never change the install, upload data or record player names in the report.
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {selectedFiles, copyFiltered, restoreFiltered} = require("../services/filteredSaves");
const {gogDosBoxArgs, verifiedGogLaunch} = require("../services/main/gogPresence");

const anthology = ["Cossacks - European Wars","Cossacks - Art Of War","Cossacks - Back To War"];
const games = new Map([
  ["caesar-iv", ["CaesarIV.exe", ["Data/Saved Games/*.c4s"]]],
  ["cossacks-anthology", ["Cossacks - Back To War/dmcr.exe", anthology.map(dir => dir + "/*.sav")]],
  ["cossacks-hd", ["dmcr.exe", ["*.sav"]]],
  ["motocross-madness-2", ["MCM2.EXE", ["profile/*/*.prf"]]],
  ["slipstream-5000", ["DOSBOX/DOSBox.exe", ["SLIPSTRM.SAV"]]],
  ["slipstream-unity", ["Slipstream.exe", ["SLIPSTRM.SAV"]]],
]);

async function snapshot(root, filter) {
  const rows = new Map();
  let bytes = 0;
  for (const name of await selectedFiles(root,filter)) {
    const file = path.join(root,name);
    const stat = await fs.lstat(file);
    bytes += stat.size;
    if (!stat.isFile() || stat.nlink !== 1 || !stat.size || bytes > 256 * 1024 ** 2) {
      throw Error("Empty, linked or oversized candidate. Check the local save files.");
    }
    rows.set(name, createHash("sha256").update(await fs.readFile(file)).digest("hex"));
  }
  return rows;
}
function changes(before,after) {
  return [...after].filter(([key,val]) => before.get(key) !== val).length;
}
function virtualStore(root) {
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA || !/^[A-Za-z]:\\/.test(root)) return null;
  return path.join(process.env.LOCALAPPDATA,"VirtualStore",root.slice(3));
}

async function verify(game, location, pause, mirror = virtualStore) {
  const spec = games.get(game);
  if (!spec || !location || !path.isAbsolute(location)) throw Error("Use a supported profile and absolute install folder.");
  const [marker,files] = spec;
  const root = await fs.realpath(location);
  const exe = path.join(root,marker);
  if (!(await fs.lstat(exe)).isFile() || path.relative(exe,await fs.realpath(exe)) !== "") throw Error("Missing or redirected executable.");
  if (game === "slipstream-5000") {
    const id = "1207658953";
    const args = await gogDosBoxArgs(id,exe,{platform:"win32",store:"gog",edition:"official",fixes:{gogDosBox:true},args:[]});
    if (!args || !await verifiedGogLaunch(id,exe,args) ||
        path.basename(args[1]).toLowerCase() !== "dosboxslip5k.conf" ||
        path.basename(args[3]).toLowerCase() !== "dosboxslip5k_single.conf") {
      throw Error("The GOG primary task and both original DOSBox configs must match this installation.");
    }
  }
  const filter = {files};
  const redirected = mirror(root);
  const before = await snapshot(root,filter);
  const virtualBefore = redirected ? await snapshot(redirected,filter) : new Map();
  await pause();
  const after = await snapshot(root,filter);
  const virtualAfter = redirected ? await snapshot(redirected,filter) : new Map();
  const result = {game, changed:changes(before,after), redirected:changes(virtualBefore,virtualAfter),
    redirectedFiles:virtualAfter.size, separateRestore:false};
  if (!result.changed || result.redirectedFiles || changes(virtualAfter,virtualBefore)) return result;
  if (game === "motocross-madness-2" && [...after.keys()].some(name => {
    const [,rider,file] = name.split("/");
    return file.toLowerCase() !== rider.toLowerCase()+".prf";
  })) throw Error("Unexpected rider profile layout. Review it before configuring sync.");
  if (game === "cossacks-anthology") {
    result.componentsChanged = anthology.filter(dir =>
      [...after].some(([name,hash]) => name.startsWith(dir+"/") && before.get(name)!==hash)).length;
  }
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),"playbound-restore-")));
  try {
    const backup = path.join(temp,"backup");
    const target = path.join(temp,"restore");
    await copyFiltered(root,backup,filter);
    await fs.mkdir(target);
    const settings = path.join(target,"control.ctl");
    await fs.writeFile(settings,"untouched");
    await restoreFiltered(backup,target,filter);
    const restored = await snapshot(target,filter);
    if (changes(restored,after) || changes(after,restored)) throw Error("Save contents changed during restore.");
    assert.equal(await fs.readFile(settings,"utf8"),"untouched");
    result.separateRestore = true;
    return result;
  } finally {
    await fs.rm(temp,{recursive:true,force:true});
  }
}
module.exports = {verify};

if (require.main === module) {
  const rl = require("node:readline/promises").createInterface({input:process.stdin,output:process.stdout});
  verify(process.argv[2],process.argv[3],() =>
    rl.question("Play, make a new save in each component and close the game. Press Enter when finished. "))
    .then(result => {
      console.log(JSON.stringify(result));
      console.log("Confirm the save loads in-game from a disposable copy before approving sync.");
      if (!result.separateRestore || (result.componentsChanged ?? 3) < 3) process.exitCode = 1;
    }).catch(err => {
      console.error(err.code || err.message);
      process.exitCode = 1;
    }).finally(() => rl.close());
}
