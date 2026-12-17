"use strict";
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const crypto = require("node:crypto");
const run = require("node:util").promisify(require("node:child_process").execFile);
const packages = require("./jk2Packages.json");
const base = "star-wars-jedi-knight-ii";
const get = slug => packages.find(p => p.slug === slug);
/** True for packs that sit in base/ and so load every time Jedi Outcast starts. */
const loadsWithGame = slug => get(slug)?.folder === "base";

function recipe(slug, install) {
  const p = get(slug);
  if (!p) return;
  if (install.baseGameSlug !== base || install.url !== p.url ||
      install.archiveSha256 !== p.sha256 || install.installerFile ||
      install.downloadKind !== "direct-zip" || install.installRelativePath !== "GameData/"+p.folder)
    throw Error("This Jedi Outcast package has changed. Update PlayBound before installing.");
  return p;
}

function campaign(edition) {
  if (["the-dark-alliance","nemesis-of-katarn","a-plot-is-brewing-in-the-outer-rim"].includes(edition))
    return get("jk2-"+edition);
}

async function installCampaign(p, source, dir, zip, bin) {
  if (!p || campaign(p.slug.slice(4))!==p) throw Error("Unknown Outcast campaign");
  await fsp.mkdir(path.dirname(dir),{recursive:true});
  const stage=await fsp.mkdtemp(path.join(path.dirname(dir),".jk2-"));
  try {
    await fsp.mkdir(path.join(stage,"base"));
    for(const file of ["jk2sp.exe","jk2gamex86.dll","OpenAL32.dll","EaxMan.dll","FFC10.dll","IFC22.dll",
      "base/assets0.pk3","base/assets1.pk3","base/assets2.pk3","base/assets5.pk3"]) {
      const from=path.join(source,file);
      if(file.endsWith(".dll") && !fs.existsSync(from))continue;
      await fsp.copyFile(from,path.join(stage,file),fs.constants.COPYFILE_FICLONE);
    }
    await place(p,stage,zip,bin);
    if(fs.existsSync(dir))throw Error("Campaign folder already exists. Remove its previous installation before reinstalling.");
    await fsp.rename(stage,dir);
    return {dir,exe:path.join(dir,"jk2sp.exe"),version:p.sha256.slice(0,12)};
  } finally { await fsp.rm(stage,{recursive:true,force:true}); }
}

async function prepareMV(dir,record) {
  const client=path.join(dir,"jk2mvmp.exe");
  if(!fs.statSync(client,{throwIfNoEntry:false})?.isFile()) throw Error("The JK2MV multiplayer client is missing.");
  const baseDir=path.join(dir,"base");
  if(!(await fsp.lstat(baseDir)).isDirectory())throw Error("Missing JK2MV data folder.");
  const files=["assets0.pk3","assets1.pk3","assets2.pk3","assets5.pk3"];
  const missing=files.filter(file=>!fs.existsSync(path.join(baseDir,file)));
  if(missing.length){
    const source=locate(record?.editions?.official || record?.editions?.base || (!record?.editionSlug && record));
    for(const file of missing)await fsp.copyFile(path.join(source,"base",file),path.join(baseDir,file),
      fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
  }
  return client;
}

function locate(record, override) {
  const roots = override ? [override] : [record?.exe && path.dirname(record.exe), record?.dir];
  for (const root of roots.filter(Boolean)) {
    for (const dir of [root,path.join(root,"GameData")]) {
      if (["jk2sp.exe","base/assets0.pk3"].every(f => fs.statSync(path.join(dir,f),{throwIfNoEntry:false})?.isFile()))
        return fs.realpathSync(dir);
    }
  }
  throw Error("Choose your Jedi Outcast installation or its GameData folder. Jedi Academy cannot run this mod.");
}

async function sha(file) {
  const h = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

function launch(p, dir) {
  const game = locate(null,path.dirname(dir));
  if (path.relative(game,dir) !== p.folder || fs.lstatSync(dir).isSymbolicLink() ||
      p.pk3.some(n=>!fs.statSync(path.join(dir,path.basename(n)),{throwIfNoEntry:false})?.isFile()))
    throw Error("Jedi Outcast mod files are missing. Reinstall this mod.");
  const executable = path.join(game,p.mp?"jk2mp.exe":"jk2sp.exe");
  if (!fs.existsSync(executable)) throw Error("Missing "+path.basename(executable));
  // Packs in base/ load with the game automatically. fs_game only selects a separate mod folder.
  const args = p.folder==="base" ? [] : ["+set","fs_game",p.folder];
  if (p.map) args.push("+map",p.map);
  return {executable,args};
}

async function remove(p,info) {
  const dir=info.dir;
  if (!dir || !fs.existsSync(dir)) return;
  if (path.basename(dir)!==p.folder || fs.lstatSync(dir).isSymbolicLink()) throw Error("Unexpected mod folder");
  for (const member of p.pk3) {
    const name=path.basename(member), file=path.join(dir,name);
    const stat=await fsp.lstat(file).catch(e=>{if(e.code!=="ENOENT") throw e;});
    if (stat?.isFile() && info.jk2Files?.[name] && await sha(file)===info.jk2Files[name]) await fsp.unlink(file);
  }
  if(p.folder!=="base") await fsp.rmdir(dir).catch(()=>{}); // Keep saves and configs.
}

async function place(p,game,zip,bin) {
  if (!bin || (await fsp.stat(zip)).size!==p.bytes || await sha(zip)!==p.sha256)
    throw Error("JKHub archive did not match the reviewed download or 7-Zip is unavailable.");
  const dir=path.join(game,p.folder);
  await fsp.mkdir(dir,{recursive:true});
  if ((await fsp.lstat(dir)).isSymbolicLink()) throw Error("Mod folder cannot be a link");
  const stage=await fsp.mkdtemp(path.join(game,".pb-stage-"));
  const info={dir,jk2Files:{}};
  try {
    // Flatten just the approved members. Never unpack executable helpers or optional overrides.
    await run(bin,["e","-y","-o"+stage,zip,...p.pk3],{windowsHide:true});
    for(const member of p.pk3) {
      const name=path.basename(member), source=path.join(stage,name);
      if (!(await fsp.lstat(source)).isFile()) throw Error("Missing "+name);
      const hash=await sha(source);
      await fsp.link(source,path.join(dir,name)); // Atomic create, never replace local files.
      info.jk2Files[name]=hash;
    }
    launch(p,dir);
    return info;
  } catch(e) {
    await remove(p,info);
    if(e.code==="EEXIST") throw Error("A matching PK3 already exists. Remove the previous copy first. Your files were kept.");
    throw e;
  } finally { await fsp.rm(stage,{recursive:true,force:true}); }
}
async function localArchive(pack,downloads) {
  const file=path.join(downloads,pack.filename);
  try {
    const stat=await fsp.lstat(file);
    if(stat.isFile() && stat.size===pack.bytes && await sha(file)===pack.sha256)return file;
  } catch { /* An unavailable Downloads directory must not block normal installation. */ }
  return null;
}
module.exports={base,get,loadsWithGame,prepareMV,campaign,installCampaign,recipe,locate,launch,remove,place,localArchive};
