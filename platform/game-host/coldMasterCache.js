import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash, randomUUID } from "node:crypto";
import { missingSteamAssetBytes, restoreSteamAssets } from "./steamMasterCache.js";
import { installationKey } from "./installationTargets.js";
import { linkedVolume } from "./volumeLinks.js";

// These targets run as the agent and can restore their executable/JAR without
// changing ownership requirements. Additional files and worlds stay in place.
const components = Object.freeze({
  mindustry: "server-release.jar", openhv: "OpenHV.Server", hypersomnia: "Hypersomnia-Headless.AppImage",
  "hurry-curry": "hurrycurry-server", ysoccer: "ysoccer-server.jar", triplea: "bin/game-headless.jar",
  xonotic: "xonotic-linux64-dedicated", flightgear: "fgms",
  "red-eclipse": "redeclipse_server_linux", "re-volt-rvgl": "rvgl.64",
  "battlefield-1942-anthology": "bf1942_lnxded.static", morrowind: "tes3mp-server.x86_64", freedoom: "zandronum-server",
});
const directory="/etc/playbound-server-masters";
const inFlight = new Map();
const worker=promisify(execFile);
export function coldLayout(root,recipe) {
  // The restore worker uses installation keys even when the status page
  // asks about a catalog slug (Deus Ex HX and OpenMoHAA, for example).
  const slug = installationKey(recipe) ?? recipe;
  if (root!=="/opt/playbound-host/games" || !/^[a-z0-9-]+$/.test(slug) || linkedVolume(root,slug))return null;
  try {
    const record=JSON.parse(fs.readFileSync(path.join(root,slug,".pb-rogly-layout.json"),"utf8"));
    return typeof record.build==="string" ? record : null;
  } catch {return null;}
}
export async function releaseLayout(root,slug,build) {
  if(root!=="/opt/playbound-host/games"||!fs.existsSync("/etc/playbound-master-layouts/"+slug+".json"))return 0;
  const result=await worker("/usr/local/sbin/pb-rogly-layout-cache",["release",slug,build],{timeout:3600000});
  return Number(result.stdout.trim()||0);
}
const coldState="/var/lib/playbound-master-receipts/cold-components";
// Only a checksum-verified eviction or restore can carry a tested revision
// across changes in inode. A replacement binary falls back to its own identity.
export function statRevision(s) {
  return [s.ino, s.size, Math.trunc(s.mtimeMs)].join("-");
}
export function verifiedRevision(record, stat, dir = coldState) {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dir, record.slug + ".revision"), "utf8"));
    if (saved.sha256 !== record.sha256 || saved.build !== record.build ||
        !/^\d+-\d+-\d+$/.test(saved.original)) return null;
    if (stat ? saved.current !== statRevision(stat) || saved.ctime !== stat.ctimeMs
             : saved.current !== null) return null;
    return saved.original;
  } catch { return null; }
}
export function saveRevision(record, original, stat, dir = coldState) {
  const marker = path.join(dir, record.slug + ".revision");
  const tmp = marker + "." + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify({
    sha256: record.sha256, build: record.build, original,
    current: stat ? statRevision(stat) : null, ctime: stat?.ctimeMs,
  }), {mode: 0o600, flag: "wx"});
  fs.renameSync(tmp, marker);
}
export function rememberEviction(record, stat) {
  fs.mkdirSync(coldState,{recursive:true,mode:0o700});
  const marker=path.join(coldState,record.slug);
  const temp=marker+"."+randomUUID();
  fs.writeFileSync(temp,record.sha256,{mode:0o600,flag:"wx"});
  fs.renameSync(temp,marker);
  if (stat) saveRevision(record, verifiedRevision(record, stat) ?? statRevision(stat), null);
}
export function masterReceipt(slug) {
  const game=installationKey(slug);
  if (!game || !Object.hasOwn(components,game)) return null;
  const file=path.join(directory,game+".json");
  try {
    const info=fs.lstatSync(file);
    if(!info.isFile() || info.uid!==0 || info.mode & 0o022 || info.size>2048) return null;
    const r=JSON.parse(fs.readFileSync(file,"utf8"));
    const relative=components[game];
    if(r.slug!==game || r.relative!==relative || r.verified!==true || !/^[a-f0-9]{64}$/.test(r.sha256) ||
      !Number.isSafeInteger(r.bytes) || r.bytes<1 || r.bytes>256*1024*1024 || typeof r.build!=="string" ||
      r.key!=="artifacts/server-masters/v1/"+game+"/"+r.sha256+"/"+relative) return null;
    return r;
  } catch {return null;}
}
export function coldMaster(root,slug) {
  const r=masterReceipt(slug);
  if(!r)return null;
  const dir=path.join(root,r.slug);
  try{
    if(fs.realpathSync(path.dirname(path.join(dir,r.relative)))!==path.dirname(path.join(dir,r.relative))) return null;
    if(fs.lstatSync(path.join(dir,r.relative),{throwIfNoEntry:false}))return null;
    return r;
  }catch{return null;}
}
/** Bytes a restore of this installation would download. Zero means it is all local. */
export function archivedBytes(root,slug) {
  const key=installationKey(slug);
  if(!key || linkedVolume(root,key))return 0;
  let bytes=(coldMaster(root,key)?.bytes ?? 0)+missingSteamAssetBytes(path.join(root,key));
  const layout=coldLayout(root,key);
  if(layout)try{
    const rows=JSON.parse(fs.readFileSync("/etc/playbound-master-layouts/"+key+".json","utf8")).files;
    bytes+=layout.indexes.reduce((sum,index)=>sum+rows[index].bytes,0);
  }catch{bytes+=1;}
  return bytes;
}
/** Bytes received so far for files that are still downloading, by destination. */
const receiving = new Map();
/** Like archivedBytes, but also counts the parts of unfinished files that have arrived. */
export function remainingBytes(root,slug) {
  const key=installationKey(slug);
  if(!key)return 0;
  const inside=path.join(root,key)+path.sep;
  let received=0;
  for(const [file,bytes] of receiving)if(file.startsWith(inside))received+=bytes;
  return Math.max(0,archivedBytes(root,slug)-received);
}
export async function restoreMaster(root,slug) {
  const key=installationKey(slug);
  if(!key || !/^[a-z0-9-]+$/.test(key) || linkedVolume(root,key))return false;
  const directory = path.resolve(root, key);
  if (inFlight.has(directory)) return inFlight.get(directory);
  const task = restoreInstallation(root, key);
  inFlight.set(directory, task);
  try {
    return await task;
  } finally {
    inFlight.delete(directory);
  }
}

async function restoreInstallation(root, key) {
  const layout=coldLayout(root,key);
  if(layout)await worker("/usr/local/sbin/pb-rogly-layout-cache",["restore",key],{timeout:4*3600000});
  const restoredDepot=await restoreSteamAssets(path.join(root,key),restoreMasterFile);
  const record = coldMaster(root, key);
  if (!record) return restoredDepot || Boolean(layout);
  const file = path.join(root, record.slug, record.relative);
  const restored = await restoreMasterFile(file, record, process.env.GAME_HOST_SECRET);
  const original = verifiedRevision(record, null);
  if (original && restored) saveRevision(record, original, fs.statSync(file));
  await fs.promises.rm(path.join(coldState, record.slug), { force: true });
  return restored;
}
// The archive connection can drop partway through a large game. undici reports
// that only as "terminated" or "fetch failed", so retry it with a freshly signed
// link and, if it keeps failing, say what was interrupted.
function interruptedDownload(error) {
  return ["terminated","fetch failed"].includes(error?.message) || error?.name==="TimeoutError" ||
    /^(UND_ERR_\w+|ECONNRESET|EPIPE|ETIMEDOUT)$/.test(error?.code || error?.cause?.code || "");
}
export async function restoreMasterFile(file,r,secret,request=fetch,wait=ms=>new Promise(done=>setTimeout(done,ms))) {
  for(let attempt=1;;attempt++){
    try{return await downloadMasterFile(file,r,secret,request);}
    catch(error){
      if(!interruptedDownload(error))throw error;
      if(attempt===3)throw Error("Private master download was interrupted",{cause:error});
      await wait(attempt*2000);
    }
  }
}
async function downloadMasterFile(file,r,secret,request) {
  const resp=await request("https://playbound.club/api/internal/archive-transfer",{
    method:"POST",headers:{authorization:"Bearer "+secret,"content-type":"application/json"},
    body:JSON.stringify({action:"get",key:r.key}),signal:AbortSignal.timeout(60000)
  });
  if(!resp.ok)throw Error("Private server master signing failed: "+resp.status);
  const info=await resp.json();
  if(!info.exists||info.sizeBytes!==r.bytes||new URL(info.url).origin!=="https://s3.rogly.net")throw Error("Private master unavailable");
  const result=await request(info.url,{redirect:"error",signal:AbortSignal.timeout(300000)});
  if(result.status!==200||!result.body)throw Error("Private master download failed");
  const tmp=path.join(path.dirname(file),".pb-restore-"+randomUUID());
  const handle = await fs.promises.open(tmp, "wx", 0o600);
  let bytes=0;const hash=createHash("sha256");
  try{
    for await(const chunk of result.body){
      bytes+=chunk.length;if(bytes>r.bytes)throw Error("Oversize server master");
      hash.update(chunk);
      await handle.writeFile(chunk);
      receiving.set(file,bytes);
    }
    if(bytes!==r.bytes||hash.digest("hex")!==r.sha256)throw Error("Server master checksum mismatch");
    await handle.chmod(file.endsWith(".jar") ? 0o644 : 0o755);
    await handle.sync();
    // No replacement of a file supplied by an update or another host start.
    await fs.promises.link(tmp, file);
  } finally {
    receiving.delete(file);
    try {
      await handle.close();
    } finally {
      await fs.promises.unlink(tmp);
    }
  }
  return true;
}
