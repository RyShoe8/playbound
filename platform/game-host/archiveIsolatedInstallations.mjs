import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const portable = process.argv[2] === "--portable";
const splitCs2 = process.argv[2] === "--cs2-reuse-steam";
const root = splitCs2 ? "/srv/verified-publications" : portable ? "/var/lib/playbound-portable-master-stage" : "/usr/local/libexec";
const receiptDir = process.env.STATE_DIRECTORY;
if (!receiptDir || !process.env.GAME_HOST_SECRET) throw Error("Requires a private receipt directory and host signing authentication");
const sha = () => createHash("sha256");
async function control(key, action, fields = {}) {
  const response = await fetch("https://playbound.club/api/internal/archive-transfer", {
    method: "POST", headers: { authorization: "Bearer " + process.env.GAME_HOST_SECRET, "content-type": "application/json" },
    body: JSON.stringify({ action, key, ...fields }), signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw Error("Control " + action + " HTTP " + response.status);
  return response.json();
}
function origin(url) {
  if (new URL(url).origin !== "https://s3.rogly.net") throw Error("Unexpected object origin");
  return url;
}
async function retry(read) {
  for (let i = 0; ; i++) {
    try { return await read(); } catch (e) { if (i >= 2) throw e; await sleep(1000 * (i+1)); }
  }
}
// Only package the isolated publisher's fixed, root-owned, read-only assets.
// Live game directories can contain identities, logs and world saves.
async function validate(dir, profile) {
  const files = new Map(profile.files.map(f => [f.path, f]));
  const pending = [dir];
  while (pending.length) {
    const item = pending.pop();
    const stat = fs.lstatSync(item);
    if (stat.uid !== (portable ? process.getuid() : 0) || (stat.mode & (profile.engineOnly ? 0o7022 : 0o7222)) || stat.isSymbolicLink()) throw Error("Mutable or untrusted publication");
    if (stat.isDirectory()) { pending.push(...fs.readdirSync(item).map(n => path.join(item,n))); continue; }
    if (!stat.isFile() || stat.nlink !== 1) throw Error("Unsupported archive entry");
    const relative = path.relative(dir,item);
    if (relative === "profile.json") continue;
    if (path.basename(dir)==="playbound-isolated-corekeeper-data-v1" && ["GameInfo.txt","GameID.txt"].includes(relative) && stat.size === 0) continue;
    const row = files.get(relative);
    if (!row || stat.size !== row.bytes) throw Error("Unrecognized installation file");
    const hash = sha(); for await (const bytes of fs.createReadStream(item)) hash.update(bytes);
    if (hash.digest("hex") !== row.sha256) throw Error("Installed asset differs from pinned file");
    files.delete(relative);
  }
  if (files.size) throw Error("Missing pinned assets");
}
// Read large immutable objects in bounded batches. Hash bytes in file order
// and check the exact Content-Range before accepting any data.
async function verifiedRemoteHash(objectUrl, size) {
  const url = origin(objectUrl), hash = sha();
  const block = 16 * 1024 * 1024, parallel = 4;
  for (let start = 0; start < size; start += block * parallel) {
    const requests = [];
    for (let offset = start; offset < Math.min(size, start + block * parallel); offset += block) {
      const end = Math.min(size, offset + block) - 1;
      requests.push(retry(async () => {
        const response = await fetch(url, {
          headers: { Range: `bytes=${offset}-${end}` },
          redirect: "error", signal: AbortSignal.timeout(300000),
        });
        if (response.status !== 206 || response.headers.get("content-range") !== `bytes ${offset}-${end}/${size}` ||
            Number(response.headers.get("content-length")) !== end - offset + 1) {
          await response.body?.cancel();
          throw Error("Unexpected private archive byte range");
        }
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length !== end - offset + 1) throw Error("Truncated private archive range");
        return bytes;
      }));
    }
    for (const bytes of await Promise.all(requests)) hash.update(bytes);
  }
  return hash.digest("hex");
}

async function snapshot(dir, name, key, profile) {
  await validate(dir, profile);
  const steamFiles = [];
  if (splitCs2) {
    const inventory = JSON.parse(fs.readFileSync("/var/lib/playbound-steam-master-files/counter-strike-2.json", "utf8"));
    const known = new Map(inventory.files.map(f => [f.path, f]));
    const queue = profile.files.filter(f => {
      const ref = known.get(f.path);
      return ref && ref.sha256 === f.sha256 && ref.bytes === f.bytes;
    });
    if (!queue.length) throw Error("No reusable CS2 assets");
    await Promise.all(Array.from({length: 4}, async () => {
      while (queue.length) {
        const f = queue.pop();
        if (!/^game\/[a-zA-Z0-9_./+-]+$/.test(f.path) || f.path.split("/").includes("..")) throw Error("Unsafe Steam path");
        const ref = "artifacts/server-masters/v1/steam/" + f.sha256.slice(0,2) + "/" + f.sha256;
        const remote = await retry(() => control(ref, "get"));
        if (!remote.exists || remote.sizeBytes !== f.bytes) throw Error("Missing archived Steam asset");
        origin(remote.url);
        steamFiles.push(f.path);
        if (steamFiles.length % 100 === 0) console.log("Verified object metadata", steamFiles.length);
      }
    }));
    steamFiles.sort();
  }
  let info = await retry(()=>control(key,"get"));
  const archiveHash = sha();
  let uploadId, size = 0, complete = false;
  const parts = [];
  if (!info.exists) uploadId = (await control(key,"start")).uploadId;
  const tar = spawn("/usr/bin/tar", ["--sort=name","--no-wildcards",...steamFiles.map(f => "--exclude=./"+f),"--mtime=@0","--owner=0","--group=0","--numeric-owner","-I","zstd -q -1 -T1","-cf","-","-C",dir,"."], { stdio:["ignore","pipe","inherit"] });
  const done = once(tar,"close");
  try {
    let buffer = Buffer.allocUnsafe(32 * 1024 * 1024), used = 0;
    async function flush() {
      if (uploadId) {
        const number = parts.length+1;
        const etag = await retry(async()=>{
          const {url}=await control(key,"part",{uploadId,partNumber:number});
          const r=await fetch(origin(url),{method:"PUT",body:buffer.subarray(0,used),signal:AbortSignal.timeout(180000)});
          if(!r.ok || !r.headers.get("etag")) throw Error("Part HTTP "+r.status);
          return r.headers.get("etag");
        });
        parts.push({partNumber:number,etag});
      }
      used=0;
    }
    for await (const data of tar.stdout) {
      archiveHash.update(data); size+=data.length;
      for (let off=0;off<data.length;) {
        const n=Math.min(data.length-off,buffer.length-used);
        data.copy(buffer,used,off,off+n); used+=n; off+=n;
        if(used===buffer.length) await flush();
      }
    }
    if ((await done)[0]!==0) throw Error("Packing failed");
    if (!size) throw Error("Empty server master archive");
    if(used) await flush();
    if(uploadId) {await control(key,"complete",{uploadId,parts});complete=true;}
    const hash=archiveHash.digest("hex");
    await retry(async()=>{
      info=await control(key,"get");
      if(!info.exists || info.sizeBytes!==size) throw Error("Remote package size mismatch");
      if (size >= 512 * 1024 * 1024) {
        if (await verifiedRemoteHash(info.url,size) !== hash) throw Error("Restored package checksum mismatch");
        return;
      }
      const r=await fetch(origin(info.url),{signal:AbortSignal.timeout(3600000)});
      if(!r.ok) throw Error("Restoring package HTTP "+r.status);
      const remote=sha(); let bytes=0;
      for await(const chunk of r.body){bytes+=chunk.length;remote.update(chunk);}
      if(bytes!==size || remote.digest("hex")!==hash) throw Error("Restored package checksum mismatch");
    });
    const receipt={directory:name,key,...(splitCs2 ? {steamFiles} : {}),bytes:size,sha256:hash,verifiedAt:new Date().toISOString()};
    const dest=path.join(receiptDir,name+".json");
    fs.writeFileSync(dest+".tmp",JSON.stringify(receipt)+"\n",{mode:0o600});fs.renameSync(dest+".tmp",dest);
    console.log(name,"verified",size);
  } finally {
    if(tar.exitCode===null)tar.kill();
    if(uploadId&&!complete)await control(key,"abort",{uploadId}).catch(()=>{});
  }
}
const targets=[];
const mounted = new Set(fs.readFileSync("/proc/self/mountinfo","utf8").split("\n").map(line=>line.split(" ")[4]));
for(const name of fs.readdirSync(root).filter(n=>(portable ? /^portable-[a-z0-9-]+$/ : /^playbound-isolated-[a-z0-9-]+$/).test(n))) {
  const dir=path.join(root,name), marker=path.join(dir,"profile.json");
  if (splitCs2 && name !== "playbound-isolated-cs2-data-v1") continue;
  if (!portable && mounted.has(dir)) continue;
  if(!fs.existsSync(marker))continue;
  const stat=fs.lstatSync(marker);
  if(!stat.isFile()||stat.uid!==(portable ? process.getuid() : 0)||stat.mode&0o022||stat.size>100*1024*1024)continue;
  const raw=fs.readFileSync(marker), profile=JSON.parse(raw);
  if (!Array.isArray(profile.files)) {
    const entries = Object.keys(profile);
    const names = fs.readdirSync(dir).filter(n => n !== "profile.json");
    const descriptor = profile[entries[0]];
    if (entries.length !== 1 || names.length !== 1 || !descriptor ||
        !Number.isSafeInteger(descriptor.binaryBytes) || descriptor.binaryBytes < 1 ||
        !/^[a-f0-9]{64}$/.test(descriptor.binarySha256)) continue;
    profile.engineOnly = true;
    profile.files = [{ path: names[0], bytes: descriptor.binaryBytes, sha256: descriptor.binarySha256 }];
  }
  if (!profile.files.length || Boolean(profile.engineOnly) !== (process.argv[2] === "--engines")) continue;
  const size=profile.files.reduce((n,f)=>n+f.bytes,0);
  const key="artifacts/server-masters/v1/"+(portable ? "portable/" : "isolated/")+name+"/"+sha().update(raw).digest("hex")+"/linux.tar.zst";
  // A split archive must never collide with a full tarball of the same profile.
  const objectKey = splitCs2 ? key.replace(sha().update(raw).digest("hex"), sha().update("steam-split-v1:").update(raw).digest("hex")) : key;
  targets.push({dir,name,key:objectKey,profile,size});
}
if (splitCs2 && targets.length !== 1) throw Error("A verified CS2 publication is required");
for(const {dir,name,key,profile} of targets.sort((a,b)=>a.size-b.size)){
  try{await snapshot(dir,name,key,profile);}catch(e){
    console.error(name,String(e.message).replace(/https?:\/\/\S+/g,"[endpoint]"));process.exitCode=1;
  }
}
