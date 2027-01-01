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
async function inspect(dir, stamps){
  const name=".playbound-manifest.json";
  const base=await fs.lstat(dir);
  if(!base.isDirectory() || base.isSymbolicLink())throw Error("Check installation path");
  const index=path.join(dir,name);
  const st=await fs.lstat(index);
  if(!st.isFile() || st.nlink!==1 || st.size>16*1024*1024)throw Error("Check file list");
  stamps?.set(name,st);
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
      stamps?.set(rel,stat);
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
     record.rollback || record.pending || record.scanning || record.importedExisting || record.store || record.steamAppId ||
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
// Only remove files created by this copy. Leave changed files, links and
// anything another process added for manual recovery, even on a failed copy.
async function discardPartial(stage,dirs,copied){
  async function unchanged(file,stamp){
    const now=await fs.lstat(file).catch(()=>null);
    return now && !now.isSymbolicLink() && stamp.dev===now.dev && stamp.ino===now.ino &&
      (stamp.isDirectory()?now.isDirectory():now.isFile() && now.nlink===1 &&
        stamp.size===now.size && stamp.mtimeMs===now.mtimeMs && stamp.ctimeMs===now.ctimeMs);
  }
  for(const [folder,stamp] of dirs)if(!await unchanged(folder,stamp))return;
  if(!dirs.has(stage))return;
  for(const [file,stamp] of copied){
    if(await unchanged(file,stamp))await fs.unlink(file).catch(()=>{});
  }
  // rmdir only succeeds on empty folders.
  for(const folder of [...dirs.keys()].reverse())await fs.rmdir(folder).catch(()=>{});
}

// A restart between the final directory rename and the installed.json commit
// leaves a complete destination. Never overwrite it or infer success from file
// sizes alone. This path is read-only and requires separate user confirmation.
async function verifyExisting(from, to, check) {
  const parent = await fs.lstat(path.dirname(to));
  if (!parent.isDirectory() || parent.isSymbolicLink()) throw Error("Linked destination");
  const [oldDir, newDir] = await Promise.all([fs.stat(from), fs.stat(to)]);
  if (oldDir.ino && oldDir.dev === newDir.dev && oldDir.ino === newDir.ino)
    throw Error("Both locations point to the same folder.");
  const source = new Map(), destination = new Map();
  const first = await inspect(from, source);
  const second = await inspect(to, destination);
  const mismatch = "The existing copy differs. Both folders were left in place.";
  if (first.bytes !== second.bytes || source.size !== destination.size) throw Error(mismatch);
  for (const [rel, stat] of source) {
    check();
    if (stat.size !== destination.get(rel)?.size) throw Error(mismatch);
    if (await digest(path.join(from, rel)) !== await digest(path.join(to, rel))) throw Error(mismatch);
  }
  // An earlier file may have changed while a later one was being hashed.
  for (const [dir, before] of [[from, source], [to, destination]]) {
    const after = new Map();
    await inspect(dir, after);
    if (before.size !== after.size) throw Error(mismatch);
    for (const [rel, stamp] of before) {
      const current = after.get(rel);
      if (!current || current.dev !== stamp.dev || current.ino !== stamp.ino ||
          current.ctimeMs !== stamp.ctimeMs || current.mtimeMs !== stamp.mtimeMs ||
          current.size !== stamp.size) throw Error(mismatch);
    }
  }
  check();
}

// Retain the source even after success. Interrupted copies are never selected.
async function copyVerified(from,to,check,beforeSwitch=check){
  const {bytes,files}=await inspect(from);
  const root=path.dirname(path.dirname(to));
  const disk=await fs.statfs(root);
  if(disk.bsize*disk.bavail<bytes+1024*1024*128)throw Error("Not enough disk space");
  const parent=path.dirname(to);
  await fs.mkdir(parent,{recursive:true});
  if((await fs.lstat(parent)).isSymbolicLink())throw Error("Linked destination");
  if(await fs.lstat(to).then(()=>true,e=>{if(e.code!=="ENOENT")throw e;return false;}))throw Error("Destination already in use");
  const stage=await fs.mkdtemp(path.join(parent,".pb-transfer-"));
  const dirs=new Map([[stage,await fs.lstat(stage)]]),copied=new Map();
  async function prepare(folder){
    if(dirs.has(folder))return;
    if(!folder.startsWith(stage+path.sep))throw Error("Invalid staging path");
    await prepare(path.dirname(folder));
    await fs.mkdir(folder);
    dirs.set(folder,await fs.lstat(folder));
  }
  try{
    for(const rel of files){
      check();
      const source=path.join(from,rel),dest=path.join(stage,rel);
      const stat=await fs.lstat(source);
      if(!stat.isFile())throw Error("Source changed");
      await prepare(path.dirname(dest));
      await fs.copyFile(source,dest,fs.constants.COPYFILE_EXCL);
      await fs.utimes(dest,stat.atime,stat.mtime);
      copied.set(dest,await fs.lstat(dest));
      if(await digest(source)!==await digest(dest))throw Error("Verification failed");
    }
    await inspect(stage);
    await inspect(from);
    beforeSwitch();
    await fs.rename(stage,to);
  }catch(error){
    await discardPartial(stage,dirs,copied);
    throw error;
  }
}
module.exports={inspect,drives,portableTarget,copyVerified,verifyExisting};
