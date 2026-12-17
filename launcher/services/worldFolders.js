"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const dst = "dont-starve-together";
const games = ["poco", "minecraft", "gemrb", "veloren", dst];
const supports = slug => games.includes(slug);
const limit = 1024 ** 3;
const maxFiles = 25000;
const fail = message => { throw new Error(message); };

// Each picker starts at the player's chosen world, never an account or install root.
// Unknown payloads fail closed instead of silently exporting half a modded world.
function classify(slug, name, dir) {
  if (name.length > 240 || name.split("/").some(s => !/^[a-zA-Z0-9_-][\w.-]*$/.test(s) ||
      /\.$/.test(s) || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(s))) return false;
  // The publisher folder contains other games. The picker checks the exact
  // Poco root. Never accept scripts, Unity cache files or arbitrary siblings.
  if (slug === "poco") {
    if (dir) return /^saves?$/i.test(name);
    return /^(?:saves?\/)?(?:poco[-_]?)?(?:save(?:game|data|file|slot)?|slot|progress|autosave|game(?:data|save))[-_]?\d{0,4}(?:\.(?:json|sav|es3|dat|bin))?$/i.test(name);
  }
  if (slug === "norco-act-one") return !dir && /^[\w-]+(?:\.(?:gor[a-z0-9]*|json|png|dat|sav|bin))?$/i.test(name);
  if (slug === "gemrb") return !dir &&
    /^(?:(?:baldur|icewind|torment|icewind2)\.(?:gam|sav|wmp|bmp)|worldmap\d*\.wmp|portrait[0-9]+\.bmp|portrt[0-9]+\.bmp|baldur[0-9]+\.wmp)$/i.test(name);
  if (slug === "veloren") return dir ? /^(saves|terrain)$/.test(name) :
    /^(meta\.ron|map\.bin|saves\/db\.sqlite|terrain\/chunk_-?\d+_-?\d+\.dat)$/.test(name);
  if (slug === dst) {
    if (dir) return /^(?:Master|Caves)(?:\/save(?:\/(?:session|backup|profile|server_temp|shardindex)(?:\/[\w-]+){0,3})?)?$/.test(name);
    return /^(Master|Caves)\/save\/(?:session\/(?:[\w-]+\/){1,4}\d+(?:\.meta)?|(?:shardindex|shardindex_time|saveindex|server_temp|worldgenoverride|shardindex_backup)(?:\.bak)?)$/.test(name);
  }
  if (slug !== "minecraft") return false;
  // Java 26.1 moved vanilla dimensions, per-player files and namespaced data.
  // https://www.minecraft.net/en-us/article/minecraft-java-edition-26-1
  if (dir && /^(dimensions(?:\/minecraft)?|players(?:\/(?:advancements|data|stats))?)$/.test(name)) return true;
  if (!dir && /^players\/(?:data\/[a-f0-9-]{36}\.dat(?:_old)?|(?:advancements|stats)\/[a-f0-9-]{36}\.json)$/.test(name)) return true;
  const dim = /^dimensions\/minecraft\/(?:overworld|the_nether|the_end)(?:\/(.+))?$/.exec(name);
  if (dim && !dim[1]) return dir;
  if (dim) name = dim[1];
  if (dir && /^data\/minecraft(?:\/maps)?$/.test(name)) return true;
  if (!dir && /^data\/minecraft\/(?:maps\/)?[\w-]+\.dat$/.test(name)) return true;
  if (dir) return /^(?:db|playerdata|stats|advancements|data|DIM-?1|(?:DIM-?1\/)?(?:region|entities|poi|data))$/.test(name);
  return /^(?:level\.dat(?:_old)?|levelname\.txt|icon\.png|world_icon\.jpeg|db\/(?:CURRENT|MANIFEST-\d+|\d+\.(?:ldb|log|sst))|(?:DIM-?1\/)?(?:region|entities|poi)\/(?:r\.-?\d+\.-?\d+\.mca|c\.-?\d+\.-?\d+\.mcc)|(?:DIM-?1\/)?data\/[\w-]+\.dat|playerdata\/[a-f0-9-]{36}\.dat(?:_old)?|(?:stats|advancements)\/[a-f0-9-]{36}\.json)$/.test(name);
}

function skip(slug, name) {
  if (slug === "poco") return /^(?:Player(?:-prev)?\.log|Unity|Crashes|output_log\.txt|settings\.json)$/i.test(name);
  if (slug === dst) return !/^(Master|Caves)(?:\/save(?:\/|$)|$)/.test(name);
  if (slug === "veloren") return /^(?:server_config|logs|screenshots|client_config|server_logs)$/.test(name);
  return slug === "minecraft" && /^(session\.lock|db\/(?:LOCK|LOG(?:\.old)?))$/.test(name);
}

function validate(slug, files) {
  if (slug === "poco") {
    if (!files.length || files.length > 64 || files.some(f => !f.size || f.size > 16 * 1024 * 1024))
      fail("No supported Poco save set. Save first, close Poco and check the files in its folder.");
    return "Poco";
  }
  const names = files.map(f => f.name);
  if (files.some(f=>!f.size && /^(?:level\.dat|meta\.ron|map\.bin|saves\/db\.sqlite|db\/CURRENT|.*\.(?:gam|sav)|(?:Master|Caves)\/save\/shardindex)$/i.test(f.name))) fail("Incomplete save data.");
  if (slug==="norco-act-one" && files.length<=128 && files.some(f=>f.size && !/\.png$/i.test(f.name))) return "NORCO";
  const has = n => names.includes(n);
  if (slug === "minecraft") {
    const java = names.some(n=>/^(?:dimensions\/minecraft\/overworld\/)?region\/r\./.test(n));
    if (!has("level.dat")) fail("Select a Minecraft world containing level.dat.");
    if (has("db/CURRENT") && names.some(n => /^db\/MANIFEST-/.test(n)) && has("levelname.txt") &&
        names.some(n => /^db\/\d+\.(ldb|log|sst)$/.test(n)) && !java) return "Bedrock";
    if (java && !names.some(n=>n.startsWith("db/"))) return "Java";
  }
  if (slug === "gemrb") {
    const gam = names.filter(n=>/\.gam$/i.test(n));
    if (gam.length === 1 && names.filter(n=>/\.sav$/i.test(n)).length === 1 &&
        names.some(n=>n.toLowerCase()===gam[0].slice(0,-4).toLowerCase()+".sav")) return "GemRB";
  }
  if (slug === "veloren" && ["meta.ron","saves/db.sqlite","map.bin"].every(has)) return "Veloren";
  if (slug === dst) {
    const full = shard => has(shard+"/save/shardindex") && names.some(n =>
      n.startsWith(shard+"/save/session/") && /\/\d+$/.test(n));
    if (full("Master") && (!names.some(n=>n.startsWith("Caves/")) || full("Caves"))) return "Cluster";
  }
  fail("Incomplete save. Choose a single complete world or campaign slot after closing the game.");
}

async function scan(slug, root, verifyDirectory) {
  await verifyDirectory(root);
  const files = [], seen = new Set();
  let bytes = 0, count = 0;
  async function walk(base) {
    const dir = path.join(root,base);
    await verifyDirectory(dir);
    const entries = (await fs.readdir(dir)).sort();
    if (slug === dst && base === "Caves" && !entries.includes("save")) fail("Caves save missing. Close both shards before backing up.");
    for (const part of entries) {
      const name = base ? base+"/"+part : part;
      if (++count > maxFiles) fail("Too many files in this save.");
      if (slug === dst && !base && /^Shard/i.test(part)) fail("Custom shard layouts require manual backup.");
      if (skip(slug,name)) continue;
      const stat = await fs.lstat(path.join(root,name));
      if (stat.isSymbolicLink() || seen.has(name.toLowerCase())) fail("Linked or duplicate save entries are unsupported.");
      seen.add(name.toLowerCase());
      if (slug === "minecraft" && ["datapacks","resourcepacks"].includes(name) && stat.isDirectory() && !(await fs.readdir(path.join(root,name))).length) continue;
      if (!classify(slug,name,stat.isDirectory())) fail("Unsupported file in this save: "+name);
      if (stat.isDirectory()) { await walk(name); continue; }
      if (!stat.isFile() || stat.nlink !== 1 || (bytes += stat.size) > limit) fail("Select regular save files totaling at most 1 GiB.");
      files.push({name,size:stat.size,mtime:stat.mtimeMs,ctime:stat.ctimeMs,ino:stat.ino,dev:stat.dev});
    }
  }
  await walk("");
  if (slug===dst && seen.has("caves") && !files.some(f=>f.name.startsWith("Caves/"))) fail("Caves save missing.");
  const kind = validate(slug,files);
  return {files,kind,mtime:new Date(Math.max(...files.map(f=>f.mtime)))};
}

async function transfer(input, output, size, start, hash) {
  const buf = Buffer.alloc(Math.min(256*1024,size));
  for (let n=0;n<size;) {
    const {bytesRead} = await input.read(buf,0,Math.min(buf.length,size-n),start+n);
    if (!bytesRead) fail("Incomplete save data.");
    const slice = buf.subarray(0,bytesRead);
    hash.update(slice);
    await output.writeFile(slice);
    n += bytesRead;
  }
}

// Single framed payload uses the existing one-file cloud slot transport.
// Store relative names, lengths and checksums only. Never store full paths.
async function pack(slug, root, target, verifyDirectory, closed) {
  await closed(slug);
  if (slug==="veloren" && process.env.VELOREN_TERRAIN) fail("Custom terrain paths cannot be backed up safely.");
  const before = await scan(slug,root,verifyDirectory);
  const out = await fs.open(target,"wx",0o600);
  try {
    for (const entry of before.files) {
      const {name,size}=entry;
      await verifyDirectory(path.dirname(path.join(root,name)));
      const input = await fs.open(path.join(root,name),"r");
      try {
        const st = await input.stat();
        if (!st.isFile() || st.nlink!==1 || ["size","dev","ino"].some(k=>st[k]!==entry[k]) ||
            st.mtimeMs!==entry.mtime || st.ctimeMs!==entry.ctime) fail("Save changed during backup.");
        const hash=createHash("sha256");
        await transfer(input,out,size,0,hash);
        entry.digest=hash.digest("hex");
      } finally { await input.close(); }
    }
    await closed(slug);
    const after=await scan(slug,root,verifyDirectory);
    if (JSON.stringify(before.files.map(({digest,...v})=>v))!==JSON.stringify(after.files)) fail("Save changed during backup.");
    const table=Buffer.from(JSON.stringify({version:1,slug,files:before.files.map(({name,size,digest})=>({name,size,digest}))}));
    if (table.length>10*1024*1024) fail("World index too large.");
    const footer=Buffer.alloc(4);
    footer.writeUInt32LE(table.length);
    await out.writeFile(table);
    await out.writeFile(footer);
  } finally { await out.close(); }
}

async function recover(slug, file, folder, verifyDirectory, assertCurrent) {
  await verifyDirectory(folder);
  const st=await fs.lstat(file);
  if (!st.isFile() || st.nlink!==1 || st.size<5 || st.size>limit+10*1024*1024+4) fail("Invalid world backup.");
  const input=await fs.open(file,"r");
  try {
    const footer=Buffer.alloc(4);
    await input.read(footer,0,4,st.size-4);
    const n=footer.readUInt32LE();
    if (!n || n>10*1024*1024 || n>st.size-4) fail("Invalid world index.");
    const table=Buffer.alloc(n);
    if ((await input.read(table,0,n,st.size-4-n)).bytesRead!==n) fail("Incomplete world index.");
    const {version,slug:game,files}=JSON.parse(table.toString());
    if (version!==1 || game!==slug || !Array.isArray(files) || files.length>maxFiles) fail("Wrong game or format.");
    const seen=new Set();
    let total=0;
    for(const {name,size,digest} of files) {
      if(typeof name!=="string" || !classify(slug,name,false) || seen.has(name.toLowerCase()) ||
        !Number.isSafeInteger(size) || size<0 || (total+=size)>limit || !/^[a-f0-9]{64}$/.test(digest)) fail("Invalid world entry.");
      seen.add(name.toLowerCase());
    }
    if(total!==st.size-4-n) fail("Wrong payload length.");
    const kind=validate(slug,files);
    assertCurrent();
    const dir=await fs.mkdtemp(path.join(folder,"PlayBound-"+kind+"-"));
    let offset=0;
    try {
      for(const {name,size,digest} of files) {
        const dest=path.join(dir,name);
        await fs.mkdir(path.dirname(dest),{recursive:true});
        await verifyDirectory(path.dirname(dest));
        const hash=createHash("sha256");
        const output=await fs.open(dest,"wx",0o600);
        try { await transfer(input,output,size,offset,hash); }
        finally { await output.close(); }
        if(hash.digest("hex")!==digest) fail("World file integrity check failed.");
        offset+=size;
      }
      assertCurrent();
      return {copyName:path.basename(dir)};
    } catch(error) {
      await fs.rm(dir,{recursive:true,force:true});
      throw error;
    }
  } finally { await input.close(); }
}
module.exports={games,supports,scan,pack,recover};
