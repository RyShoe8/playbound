import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const receipts = "/var/lib/playbound-steam-master-files";
const markerName = ".pb-rogly-depot.json";
const restores = new Map();
const safeDir = /^(?:[a-z0-9][a-z0-9-]*|\.pb-rollback-[a-z0-9-]+)$/;
const staticAsset = /\.(vpk|pak|assets|resource|resources|bank|bundle|bsp|pck|ksh|wem|ogg|bik|usm|dds|upk|dat)$/i;

function storedBuilds(dir, builds) {
  if (!Array.isArray(builds) || !builds.length) throw Error("Missing Steam build identity");
  for (const [name, expected] of builds) {
    if (!/^appmanifest_\d+\.acf$/.test(name) || !/^\d+$/.test(expected)) throw Error("Invalid build identity");
    const manifest = path.join(dir,"steamapps",name);
    if (fs.realpathSync(manifest)!==manifest ||
        fs.readFileSync(manifest,"utf8").match(/"buildid"\s*"(\d+)"/i)?.[1]!==expected) throw Error("Steam build changed");
  }
}
function destination(dir, row) {
  if (typeof row.path!=="string" || path.isAbsolute(row.path) || !staticAsset.test(row.path) ||
      row.path.split("/").some(part=>!part || part==="." || part==="..") ||
      !/^[0-9a-f]{64}$/.test(row.sha256) || row.key!=="artifacts/server-masters/v1/steam/"+row.sha256.slice(0,2)+"/"+row.sha256 ||
      !Number.isSafeInteger(row.bytes) || row.bytes<=0) throw Error("Invalid server asset record");
  const file = path.join(dir,row.path);
  if(fs.realpathSync(path.dirname(file))!==path.dirname(file))throw Error("Installation directory changed");
  return file;
}
async function fileHash(file) {
  const h=createHash("sha256");
  for await(const bytes of fs.createReadStream(file))h.update(bytes);
  return h.digest("hex");
}
export async function releaseSteamAssets(root, folder) {
  if(!safeDir.test(folder))throw Error("Invalid installation directory");
  const receipt=path.join(receipts,folder+".json");
  if(!fs.existsSync(receipt))return 0;
  const dir=path.join(root,folder);
  if(fs.realpathSync(dir)!==dir)throw Error("Unexpected installation location");
  const marker=path.join(dir,markerName);
  if(fs.existsSync(marker))return 0;
  const inventory=JSON.parse(fs.readFileSync(receipt,"utf8"));
  if(inventory.directory!==folder)throw Error("Invalid installation identity");
  storedBuilds(dir,inventory.builds);
  const files=[];
  for(const row of inventory.files.filter(r=>staticAsset.test(r.path))){
    const file=destination(dir,row);
    const info=fs.lstatSync(file,{throwIfNoEntry:false});
    if(!info?.isFile() || info.nlink!==1 || info.size!==row.bytes)continue;
    if(await fileHash(file)!==row.sha256)continue;
    files.push({...row,mode:info.mode & 0o777,ino:info.ino,ctime:info.ctimeMs});
  }
  if(!files.length)return 0;
  const record={builds:inventory.builds,files};
  const pending=marker+"."+process.pid;
  fs.writeFileSync(pending,JSON.stringify(record),{flag:"wx",mode:0o600});
  try{fs.linkSync(pending,marker);}finally{fs.unlinkSync(pending);}
  let bytes=0;
  for(const row of files){
    const file=destination(dir,row);
    const live=fs.lstatSync(file);
    if(live.ino===row.ino && live.ctimeMs===row.ctime){fs.unlinkSync(file);bytes+=row.bytes;}
  }
  return bytes;
}
/** Size of the archived files this installation is waiting for. */
export function missingSteamAssetBytes(dir) {
  try{
    return JSON.parse(fs.readFileSync(path.join(dir,markerName),"utf8")).files
      .reduce((sum,row)=>sum+(fs.lstatSync(path.join(dir,row.path),{throwIfNoEntry:false})?0:row.bytes),0);
  }catch(error){return error.code==="ENOENT"?0:1;}
}
export async function restoreSteamAssets(dir, restoreFile) {
  if(!safeDir.test(path.basename(dir)))return false;
  const marker=path.join(dir,markerName);
  if(!fs.existsSync(marker))return false;
  if(restores.has(dir))return restores.get(dir);
  const task=hydrate();
  restores.set(dir,task);
  try{return await task;}finally{restores.delete(dir);}
  async function hydrate(){
    if(fs.realpathSync(marker)!==marker)throw Error("Unexpected cache marker");
    const record=JSON.parse(fs.readFileSync(marker,"utf8"));
    storedBuilds(dir,record.builds);
    const missing=record.files.filter(row=>!fs.lstatSync(destination(dir,row),{throwIfNoEntry:false}));
    const required=missing.reduce((sum,row)=>sum+row.bytes,0);
    const stat=fs.statfsSync(dir);
    if(required && stat.bavail*stat.bsize < required+1024**3)throw Error("Insufficient disk to restore this server installation");
    for(const row of missing){
      const file=destination(dir,row);
      await restoreFile(file,row,process.env.GAME_HOST_SECRET);
      fs.chmodSync(file,row.mode & 0o777);
    }
    fs.unlinkSync(marker);
    return true;
  }
}

/** Files of this installation that the archive already holds, checked against the bytes on disk. */
export async function archivedAssets(root, folder, receiptDir = receipts) {
  if(!safeDir.test(folder))throw Error("Invalid installation directory");
  const receipt=path.join(receiptDir,folder+".json");
  if(!fs.existsSync(receipt))throw Error("Archived recovery files are not recorded for this installation");
  const dir=path.join(root,folder);
  const inventory=JSON.parse(fs.readFileSync(receipt,"utf8"));
  if(inventory.directory!==folder)throw Error("Invalid installation identity");
  try{storedBuilds(dir,inventory.builds);}
  catch{throw Error("Archived recovery files are for another build; retry after the daily archive refresh");}
  const files=[];
  for(const row of inventory.files.filter(r=>staticAsset.test(r.path))){
    const file=destination(dir,row);
    const info=fs.lstatSync(file,{throwIfNoEntry:false});
    if(!info?.isFile() || info.size!==row.bytes || await fileHash(file)!==row.sha256)continue;
    files.push({...row,mode:info.mode & 0o777});
  }
  return {builds:inventory.builds,files};
}
/**
 * Write a recovery copy holding everything except the archived files, plus the
 * marker restoreSteamAssets uses to fetch them. This is the same form an idle
 * installation has after releaseSteamAssets.
 */
export async function writeArchivedCopy(source, destinationDir, record) {
  const archived=new Set(record.files.map(row=>path.join(source,row.path)));
  await fs.promises.cp(source,destinationDir,{recursive:true,errorOnExist:true,force:false,preserveTimestamps:true,
    verbatimSymlinks:true,filter:file=>!archived.has(file)});
  fs.writeFileSync(path.join(destinationDir,markerName),JSON.stringify(record),{flag:"wx",mode:0o600});
}
/** Move still-matching archived files back, so a failed update need not download them again. */
export async function reclaimArchivedFiles(from, dir) {
  const record=JSON.parse(fs.readFileSync(path.join(dir,markerName),"utf8"));
  for(const row of record.files){
    const source=path.join(from,row.path), target=destination(dir,row);
    if(fs.lstatSync(target,{throwIfNoEntry:false}))continue;
    const info=fs.lstatSync(source,{throwIfNoEntry:false});
    if(!info?.isFile() || info.size!==row.bytes || await fileHash(source)!==row.sha256)continue;
    fs.renameSync(source,target);
    fs.chmodSync(target,row.mode & 0o777);
  }
}
