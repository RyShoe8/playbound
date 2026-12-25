import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { binaryVolume } from "./volumeLinks.js";

const run=promisify(execFile);
const pending=new Map();
const registry="/etc/playbound-master-catalog/approved.json";
let previous;

function approvedCatalog() {

  try{
    const info=fs.lstatSync(registry);
    if(!info.isFile()||info.uid!==0||info.mode&0o022||info.size>65536)return null;
    const identity=info.ino+":"+info.ctimeMs;
    if(previous?.identity!==identity)previous={identity,data:JSON.parse(fs.readFileSync(registry,"utf8"))};
    return /^[a-f0-9]{64}$/.test(previous.data.sha256) ? previous.data : null;
  }catch{return null;}
}

export function provisionableMaster(slug) {
  const catalog=approvedCatalog();
  if (!catalog || typeof slug!=="string" || !/^[a-z0-9][a-z0-9-]{0,95}$/.test(slug) ||
      !Object.hasOwn(catalog.games,slug) || !["steam","portable"].includes(catalog.games[slug])) return null;
  const bytes=catalog.bytes?.[slug];
  return {sha256:catalog.sha256,provider:catalog.games[slug],bytes:Number.isSafeInteger(bytes)&&bytes>0?bytes:0};
}

export function archivedSteamBuild(slug, appId, catalog = approvedCatalog()) {
  if (!Number.isSafeInteger(appId) || appId <= 0 || catalog?.games?.[slug] !== "steam") return;
  const build = catalog.steamBuilds?.[slug]?.["appmanifest_" + appId + ".acf"];
  if (typeof build === "string" && /^\d{1,20}$/.test(build)) return build;
}

export async function restorePrivateMedia(game,file) {
  const catalog=approvedCatalog();
  if (!catalog || !catalog.media?.includes(game) || fs.existsSync(file)) return false;
  if (!["goldeneye-source","open-fortress"].includes(game)) throw Error("Unsupported server media");
  const parent=path.dirname(file);
  fs.mkdirSync(parent,{recursive:true,mode:0o700});
  if (fs.realpathSync(parent)!==parent || path.basename(parent)!==".pb-artifact-cache") throw Error("Invalid server media cache");
  const temp=fs.mkdtempSync(path.join(parent,".rogly-media-"));
  try {
    const tree=path.join(temp,"media");
    await run("/usr/local/sbin/pb-restore-rogly-portable",[catalog.sha256,"portable-"+game+"-media",tree],
      {timeout:3600000,maxBuffer:65536});
    const archived=path.join(tree,path.basename(file));
    try { fs.linkSync(archived,file); } catch(error) { if(error.code!=="EEXIST")throw error; }
    return true;
  } finally { fs.rmSync(temp,{force:true,recursive:true}); }
}
// A published world uses the private volume directly. Do not download a second
// Steam installation or stat a sleeping volume during a health request.
export function volumeRevision(slug, binaries, mounted = inventoryProbe(), read = file => fs.readFileSync(file, "utf8"), volumeOf = binaryVolume) {
  if (!/^[a-z0-9-]+$/.test(slug) || binaries?.length !== 1) return null;
  const directory = "playbound-isolated-" + slug + "-data-v1";
  if (volumeOf(binaries[0]) !== directory || !mounted(binaries)) return null;
  try {
    // The private Arma volume uses the portable receipt. Match the immutable
    // pins in tools/provision-rogly-master.py without accessing root's registry.
    const receiptName = slug === "arma-3" ? "portable-arma-3" : directory;
    const receipt = JSON.parse(read("/var/lib/playbound-master-receipts/" + receiptName + ".json"));
    if (slug === "arma-3" && (receipt.bytes !== 2785164305 ||
        receipt.key !== "artifacts/server-masters/v1/portable/portable-arma-3/2a0397af2d343badf97940a2b1ba11ef8dcd53bfb76692b1ce58bf832d18b7ae/linux.tar.zst" ||
        receipt.sha256 !== "74476e115304490df2dc6f9afa09c216ed283484b471bde34d4f47b2295f8a47")) return null;
    return receipt.directory === receiptName && /^[0-9a-f]{64}$/.test(receipt.sha256) && receipt.verifiedAt
      ? "volume-" + receipt.sha256 : null;
  } catch { return null; }
}

// Opening a sleeping automount can take minutes. Use async I/O before
// handing off to synchronous recipe resolution so the health API stays live.
export async function prepareVolume(slug, binaries, probe = inventoryProbe(), stat = fs.promises.stat, read, open = openRentalVolume, volumeOf = binaryVolume) {
  if (!probe(binaries)) return null;
  const revision = volumeRevision(slug, binaries, probe, read, volumeOf);
  if (!revision) throw Error("Missing verified server volume receipt");
  await open(volumeOf(binaries[0]));
  const info = await stat(binaries[0]);
  if (!info.isFile()) throw Error("Missing server volume executable");
  return revision;
}

/** On-demand folders a customer's server of this game runs from. Names only, so none of them is opened. */
export function rentalVolumes(slug, gameOf, readMounts = () => fs.readFileSync("/proc/self/mountinfo","utf8")) {
  const names = new Set();
  try {
    for (const line of readMounts().split("\n")) {
      if (!line.includes(" - autofs systemd-1 ")) continue;
      const root = line.split(" ",6)[4];
      if (/^\/usr\/local\/libexec\/playbound-isolated-[a-z0-9-]+$/.test(root) && gameOf(path.basename(root)) === slug) names.add(path.basename(root));
    }
  } catch { /* Without mount information the runtime opens its own folder, as before. */ }
  return [...names];
}

export function rentalVolumeIsCold(name, cache = "/var/cache/playbound-master-volumes") {
  return !fs.existsSync(path.join(cache, name));
}

// The runtime opens these folders itself, but by then the start timer is running
// and a large download would use it up. A child process waits for the download,
// so it does not hold one of this process's few file system threads.
export async function openRentalVolume(name, open = run) {
  try {
    await open("/usr/bin/stat", ["--", "/usr/local/libexec/" + name + "/profile.json"], { timeout: 65 * 60_000 });
  } catch {
    throw Error("The game files could not be downloaded. Check storage connectivity and available disk space.");
  }
}

/** Whether a published volume would have to be downloaded. Never looks inside the volume. */
export function volumeIsCold(binaries, probe = inventoryProbe(), cache = "/var/cache/playbound-master-volumes") {
  return Boolean(probe(binaries)) && binaries.some(file => { const name = binaryVolume(file); return name && !fs.existsSync(path.join(cache, name)); });
}

export async function provisionPrivateMaster(gamesRoot,slug) {
  const record=provisionableMaster(slug);
  if(!record)return false;
  const dir=path.join(gamesRoot,slug);
  if(pending.has(dir))return pending.get(dir);
  if(fs.lstatSync(dir,{throwIfNoEntry:false}))return false;
  if(fs.realpathSync(gamesRoot)!==gamesRoot)throw Error("Game install directory changed");
  const task=(async()=>{
    const isSteam=record.provider==="steam";
    try{
      await run(isSteam?"/usr/local/sbin/pb-restore-rogly-steam":"/usr/local/sbin/pb-restore-rogly-portable",
        [record.sha256,isSteam?slug:"portable-"+slug,dir],{timeout:4*3600_000,maxBuffer:65536});
    }catch{
      throw Error("The private game server master could not be restored. Check storage connectivity and available disk space.");
    }
    return true;
  })();
  pending.set(dir,task);
  try{return await task;}finally{pending.delete(dir);}
}

// Reading file metadata inside an automount restores the entire server.
export function inventoryProbe(readMounts = () => fs.readFileSync("/proc/self/mountinfo","utf8"), volumeOf = binaryVolume) {
  const roots = new Set();
  try {
    for (const line of readMounts().split("\n")) {
      if (line.includes(" - autofs systemd-1 ")) roots.add(line.split(" ",6)[4]);
    }
  } catch {
    if (process.platform === "linux") return binaries => binaries?.some(file => Boolean(volumeOf(file))) ?? false;
  }
  // Without any on-demand folder there is no link worth reading.
  if (!roots.size) return () => false;
  return binaries => binaries?.some(file => roots.has("/usr/local/libexec/" + volumeOf(file))) ?? false;
}
