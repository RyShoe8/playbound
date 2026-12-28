"use strict";
const path=require("node:path");
const fs=require("node:fs/promises");
const {createReadStream}=require("node:fs");
const {createHash}=require("node:crypto");

async function drives(paths){
  const rows=[];
  for(const root of new Set(paths.filter(p=>p && path.isAbsolute(p)).map(p=>path.parse(p).root))){
    try{
      const disk=await fs.statfs(root);
      rows.push({root,free:disk.bavail*disk.bsize,total:disk.blocks*disk.bsize});
    }catch{ /* A removable drive may have disconnected. */ }
  }
  return rows;
}

// Only portable, fully inventoried builds qualify for the bulk action. The
// ordinary updater can still reconcile user data through its recovery flow.
async function inspect(dir){
  const name=".playbound-manifest.json";
  const base=await fs.lstat(dir);
  if(!base.isDirectory() || base.isSymbolicLink())throw Error("Check installation path");
  const index=path.join(dir,name);
  const st=await fs.lstat(index);
  if(!st.isFile() || st.size>16*1024*1024)throw Error("Check file list");
  const manifest=JSON.parse(await fs.readFile(index,"utf8"));
  if(!manifest || Array.isArray(manifest) || typeof manifest!=="object")throw Error("Check file list");
  const files=[];
  let bytes=0;
  async function walk(folder){
    for(const item of await fs.readdir(folder,{withFileTypes:true})){
      const full=path.join(folder,item.name);
      if(full===index)continue;
      if(item.isSymbolicLink())throw Error("Linked files need review");
      if(item.isDirectory()){await walk(full);continue;}
      const rel=path.relative(dir,full);
      const stat=await fs.lstat(full);
      if(!stat.isFile() || stat.nlink!==1 || !Object.hasOwn(manifest,rel))throw Error("Additional files need review");
      const stamp=manifest[rel];
      if(stamp?.size!==stat.size || !Number.isFinite(stamp.mtimeMs) || Math.abs(stamp.mtimeMs-stat.mtimeMs)>2000)
        throw Error("Modified files need review");
      files.push(rel);
      bytes+=stat.size;
    }
  }
  await walk(dir);
  if(!files.length || files.length!==Object.keys(manifest).length)throw Error("Incomplete installation");
  return {bytes:bytes+st.size,files:[...files,name]};
}

async function digest(file){
  const hash=createHash("sha256");
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest("hex");
}
function portableTarget(record,slug,edition,root){
  if(![slug,edition].every(s=>typeof s==="string" && /^[a-z0-9_][a-z0-9._-]*$/i.test(s) && !s.endsWith(".")) ||
     !path.isAbsolute(root) || !path.isAbsolute(record?.dir||"") ||
     path.basename(record.dir)!==edition || path.basename(path.dirname(record.dir))!==slug ||
     record.rollback || record.pending || record.scanning || record.store || record.steamAppId ||
     !path.isAbsolute(record.exe||""))return;
  const exe=path.relative(record.dir,record.exe);
  if(!exe || exe.startsWith("..") || path.isAbsolute(exe))return;
  const dir=path.join(root,slug,edition);
  const relative=path.relative(record.dir,dir);
  if(!relative || (!path.isAbsolute(relative) && !relative.startsWith(".."+path.sep)))return;
  for(const [k,v] of Object.entries(record)){
    if(k!=="dir" && k!=="exe" && JSON.stringify(v??null).toLowerCase().includes(JSON.stringify(record.dir).slice(1,-1).toLowerCase()))return;
  }
  return {...record,dir,exe:path.join(dir,exe)};
}
// Retain the source even after success. Interrupted copies are never selected.
async function copyVerified(from,to,check){
  const {bytes,files}=await inspect(from);
  const root=path.dirname(path.dirname(to));
  const disk=await fs.statfs(root);
  if(disk.bsize*disk.bavail<bytes+1024*1024*128)throw Error("Not enough disk space");
  const parent=path.dirname(to);
  await fs.mkdir(parent,{recursive:true});
  if((await fs.lstat(parent)).isSymbolicLink())throw Error("Linked destination");
  if(await fs.lstat(to).then(()=>true,e=>{if(e.code!=="ENOENT")throw e;return false;}))throw Error("Destination already in use");
  const stage=await fs.mkdtemp(path.join(parent,".pb-transfer-"));
  for(const rel of files){
    check();
    const source=path.join(from,rel),dest=path.join(stage,rel);
    const stat=await fs.lstat(source);
    if(!stat.isFile())throw Error("Source changed");
    await fs.mkdir(path.dirname(dest),{recursive:true});
    await fs.copyFile(source,dest,fs.constants.COPYFILE_EXCL);
    await fs.utimes(dest,stat.atime,stat.mtime);
    if(await digest(source)!==await digest(dest))throw Error("Verification failed");
  }
  await inspect(stage);
  await inspect(from);
  check();
  await fs.rename(stage,to);
}
module.exports={inspect,drives,portableTarget,copyVerified};
