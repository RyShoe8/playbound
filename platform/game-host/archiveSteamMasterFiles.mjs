import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const root = "/opt/playbound-host/games";
const state = process.env.STATE_DIRECTORY;
const inventories = "/var/lib/playbound-steam-master-inventory";
if (!state || !process.env.GAME_HOST_SECRET) throw Error("Missing private archive configuration");
const objects = path.join(state,"objects");
fs.mkdirSync(objects,{recursive:true,mode:0o700});

async function retry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (error) {
      if (i >= 3) throw error;
      await delay(1000 * 2**i);
    }
  }
}
async function control(action,key,fields={}) {
  const r=await fetch("https://playbound.club/api/internal/archive-transfer",{method:"POST",
    headers:{authorization:"Bearer "+process.env.GAME_HOST_SECRET,"content-type":"application/json"},
    body:JSON.stringify({action,key,...fields}),signal:AbortSignal.timeout(60000)});
  if(!r.ok) throw Error("Archive signing failed: "+action+" "+r.status);
  return r.json();
}
function url(input) {
  if(new URL(input).origin!=="https://s3.rogly.net")throw Error("Unexpected archive origin");
  return input;
}
function writeRecord(file,r) {
  const temporary = file + "." + randomUUID() + ".tmp";
  fs.writeFileSync(temporary,JSON.stringify(r),{mode:0o600});fs.renameSync(temporary,file);
}
async function hashes(filename) {
  const sha=createHash("sha256"),steam=createHash("sha1");
  for await(const bytes of fs.createReadStream(filename)){sha.update(bytes);steam.update(bytes);}
  return [steam.digest("hex"),sha.digest("hex")];
}
async function store(folder,[relative,size,steamHash],packageFile) {
  const file=packageFile || path.join(root,folder,relative);
  if((packageFile ? path.dirname(file)!==state : !file.startsWith(path.join(root,folder)+"/")) || fs.realpathSync(file)!==file)throw Error("Source path changed");
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size!==size)throw Error("Source size changed");
  const [upstream,sha]=await hashes(file);
  if(upstream!==steamHash)throw Error("Source differs from installed depot");
  const area = process.argv[2] === "--packages" ? "packages" : "steam";
  const key="artifacts/server-masters/v1/"+area+"/"+sha.slice(0,2)+"/"+sha;
  const receiptFile=path.join(objects,sha+".json");
  if(fs.existsSync(receiptFile))return JSON.parse(fs.readFileSync(receiptFile));
  let info=await retry(()=>control("get",key));
  if(!info.exists){
    const {uploadId}=await control("start",key);
    try{
      const parts=[];
      const fd=fs.openSync(file,"r");
      try{
        const hash=createHash("sha256");
        for(let pos=0;pos<size;){
          const data=Buffer.allocUnsafe(Math.min(size-pos,32*1024*1024));
          let used=0;
          while(used<data.length){
            const n=fs.readSync(fd,data,used,data.length-used,pos+used);
            if(!n)throw Error("Source truncated");
            used+=n;
          }
          pos+=used;hash.update(data);
          const partNumber=parts.length+1;
          const etag=await retry(async()=>{
            const p=await control("part",key,{uploadId,partNumber});
            const r=await fetch(url(p.url),{method:"PUT",body:data,redirect:"error",signal:AbortSignal.timeout(180000)});
            if(!r.ok||!r.headers.get("etag"))throw Error("Archive part failed: "+r.status);
            return r.headers.get("etag");
          });
          parts.push({partNumber,etag});
        }
        if(hash.digest("hex")!==sha)throw Error("Depot file changed during upload");
      }finally{fs.closeSync(fd);}
      await control("complete",key,{uploadId,parts});
    }catch(e){await control("abort",key,{uploadId}).catch(()=>{});throw e;}
  }
  await retry(async()=>{
    info=await control("get",key);
    if(!info.exists||info.sizeBytes!==size)throw Error("Remote file size mismatch");
    const r=await fetch(url(info.url),{redirect:"error",signal:AbortSignal.timeout(3600000)});
    if(!r.ok)throw Error("Archive restore failed: "+r.status);
    const hash=createHash("sha256");let bytes=0;
    for await(const chunk of r.body){hash.update(chunk);bytes+=chunk.length;}
    if(bytes!==size||hash.digest("hex")!==sha)throw Error("Remote checksum mismatch");
  });
  const record={key,sha256:sha,bytes:size};
  writeRecord(receiptFile,record);
  return record;
}
if (process.argv[2] === "--packages") {
  const list = execFileSync("dpkg-query",["-W","-f=${binary:Package} ${Version}\n"],{encoding:"utf8"}).trim().split("\n");
  const priorFile = path.join(state,"packages.json");
  const packages = fs.existsSync(priorFile) ? JSON.parse(fs.readFileSync(priorFile)) : [];
  const failures = [];
  for (const line of list) {
    const [pkg,version] = line.split(" ");
    if (!/^(?:0ad|bzflag-server|freeciv|freedoom|gemrb|hedgewars|minetest|openarena|openttd|spring|supertuxkart|teeworlds|wesnoth)(?:-[\w.-]+)?$/.test(pkg)) continue;
    if (packages.some(r=>r.pkg===pkg && r.version===version)) continue;
    const tmp = path.join(state,"download-"+process.pid);
    fs.mkdirSync(tmp,{mode:0o700,recursive:true});
    try {
      try {
        execFileSync("apt-get",["-qq","download",pkg+"="+version],{cwd:tmp,timeout:900000,stdio:"pipe"});
      } catch (error) {
        const profiles=JSON.parse(fs.readFileSync("/opt/playbound-host/agent/nativePackageProfiles.json"));
        const pinned=Object.values(profiles).find(p=>p.version===version && p.url?.split("/").pop().startsWith(pkg+"_"));
        if (!pinned || !/^[a-f0-9]{64}$/.test(pinned.archiveSha256)) throw error;
        const uri=new URL(pinned.url);
        if(uri.protocol!=="https:" || !["deb.debian.org","archive.ubuntu.com"].includes(uri.hostname))throw error;
        const target=path.join(tmp,path.basename(uri.pathname));
        execFileSync("curl",["-q","--fail","--silent","--proto","=https","--max-time","300","-o",target,pinned.url]);
        const [,sha]=await hashes(target);
        if(sha!==pinned.archiveSha256 || fs.statSync(target).size!==pinned.archiveBytes)throw Error("Distro archive differs from the reviewed package");
      }
      const files = fs.readdirSync(tmp).filter(n=>n.endsWith(".deb"));
      if(files.length!==1)throw Error("Unexpected apt result");
      const file=path.join(state,files[0]); fs.renameSync(path.join(tmp,files[0]),file);
      try {
        const [upstream]=await hashes(file);
        const blob=await store(pkg,["",fs.statSync(file).size,upstream],file);
        packages.push({pkg,version,filename:files[0],...blob});
        writeRecord(path.join(state,"packages.json"),packages);
        console.log("Verified package",pkg,version);
      }finally{fs.unlinkSync(file);}
    } catch(e) { failures.push(pkg);console.error("Unavailable exact distro package",pkg,version); }
    finally{fs.rmSync(tmp,{force:true,recursive:true});}
  }
  if(failures.length)process.exitCode=1;
} else {
const seen=new Set();
for(;;){
  const names=fs.readdirSync(inventories).filter(n=>n.endsWith(".json")&&!seen.has(n) && (process.argv[2] !== "--prefetch" || !n.startsWith(".")))
    .sort((a,b)=>Number(a.startsWith("."))-Number(b.startsWith("."))||a.localeCompare(b));
  for(const name of names){
    const inv=JSON.parse(fs.readFileSync(path.join(inventories,name)));
    if(name!==inv.directory+".json"||!/^([a-z0-9-]+|\.pb-rollback-[a-z0-9-]+)$/.test(inv.directory))throw Error("Invalid installation identity");
    const previousFile=path.join(state,name);
    if (process.argv[2] !== "--prefetch" && fs.existsSync(previousFile)) {
      const previous=JSON.parse(fs.readFileSync(previousFile));
      if (inv.depotIdentity && previous.depotIdentity===inv.depotIdentity) {seen.add(name);continue;}
      // Older receipts predate depotIdentity. Reuse only when every large file
      // matches its verified upstream hash, or when the small-file pack ranges
      // were taken from the unchanged original build inventory.
      if (!previous.depotIdentity &&
          JSON.stringify(previous.builds)===JSON.stringify(inv.builds)) {
        const large=inv.files.filter(([,size])=>size>=8*1024*1024);
        const known=new Map(previous.files.map(row=>[row.path,row]));
        const matches=process.argv[2]!=="--small" && large.length===previous.files.length &&
          large.every(([rel,size,sha])=>known.get(rel)?.steamSha1===sha && known.get(rel)?.bytes===size);
        if(matches){if(inv.depotIdentity)writeRecord(previousFile,{...previous,depotIdentity:inv.depotIdentity});seen.add(name);continue;}
      }
    }
    if (process.argv[2] === "--small") {
      const rows = inv.files.filter(([,size]) => size < 8*1024*1024);
      const files = [];
      for (let start = 0; start < rows.length;) {
        let end = start, total = 0;
        while (end < rows.length && total < 128*1024*1024) total += rows[end++][1];
        const temporary = path.join(state,"depot-pack-"+process.pid+".tar.gz");
        try {
          execFileSync("/usr/bin/python3",[fileURLToPath(new URL("./steam-master-pack.py",import.meta.url)),
            path.join(inventories,name),String(start),String(end),temporary],{timeout:900000});
          const [sha1] = await hashes(temporary);
          const blob = await store(inv.directory,["",fs.statSync(temporary).size,sha1],temporary);
          files.push({start,end,...blob});
        } finally { fs.rmSync(temporary,{force:true}); }
        start=end;
      }
      writeRecord(path.join(state,name),{directory:inv.directory,builds:inv.builds,depotIdentity:inv.depotIdentity,format:"tar.gz",files});
      console.log("Verified small depot files",inv.directory,rows.length,files.length);
      seen.add(name);
      continue;
    }
    const eligible=inv.files.filter(([,size])=>size>=8*1024*1024);
    const outputs=[];
    const queue=[...eligible];
    const work=async()=>{
      while(queue.length){
        const row=queue.shift();
        const object=await store(inv.directory,row);
        outputs.push({path:row[0],steamSha1:row[2],...object});
      }
    };
    // Each worker handles one file at a time. Reuse receipts across builds.
    await Promise.all(Array.from({length: process.argv[2] === "--prefetch" ? 3 : 1}, work));
    if (process.argv[2] === "--prefetch") { seen.add(name); console.log("Prefetched",inv.directory); continue; }
    writeRecord(path.join(state,name),{directory:inv.directory,builds:inv.builds,depotIdentity:inv.depotIdentity,files:outputs});
    console.log("Verified large depot files",inv.directory,outputs.length,outputs.reduce((n,f)=>n+f.bytes,0));
    seen.add(name);
  }
  if(fs.existsSync(path.join(inventories,"complete"))) {
    // The producer may publish more records while this pass uploads a large game.
    const pending=fs.readdirSync(inventories).some(name=>name.endsWith(".json") &&
      !seen.has(name) && (process.argv[2]!=="--prefetch" || !name.startsWith(".")));
    if(!pending)break;
    continue;
  }
  await delay(10000);
}

}
