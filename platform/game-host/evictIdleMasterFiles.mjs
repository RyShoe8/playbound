import fs from "node:fs";
import path from "node:path";
import { INSTALLATION_TARGETS } from "./installationTargets.js";
const games="/opt/playbound-host/games";
const now=Date.now();
const hour=3600_000;
const secret=process.env.GAME_HOST_SECRET;
const dataFile=/\.(vpk|pak|assets|resource|resources|bank|bundle|bsp|pck|ksh|wem|ogg|bik|usm|dds|upk|dat)$/i;
if(!secret)throw Error("Host authentication is required");

async function release(payload) {
  const response=await fetch("http://127.0.0.1:8741/updates",{method:"POST",headers:{
    authorization:"Bearer "+secret,"content-type":"application/json"},body:JSON.stringify(payload),
    signal:AbortSignal.timeout(3600_000)});
  if(response.status===409)return;
  if(!response.ok)throw Error("Master release failed: "+response.status);
}
const registry="/etc/playbound-server-masters";
if(fs.existsSync(registry))for(const name of fs.readdirSync(registry).filter(n=>n.endsWith(".json"))){
  const record=JSON.parse(fs.readFileSync(path.join(registry,name)));
  const stat=fs.lstatSync(path.join(games,record.slug,record.relative),{throwIfNoEntry:false});
  if(stat?.isFile() && now-stat.ctimeMs>hour)await release({action:"evict-cached-master",key:record.slug});
}
const receipts="/var/lib/playbound-steam-master-files";
if(fs.existsSync(receipts))for(const name of fs.readdirSync(receipts).filter(n=>n.endsWith(".json"))){
  const folder=name.slice(0,-5);
  const backup=folder.match(/^\.pb-rollback-([a-z0-9-]+)-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/);
  const key=backup?.[1]||folder;
  if(!Object.hasOwn(INSTALLATION_TARGETS,key))continue;
  const dir=path.join(games,folder);
  if(!fs.existsSync(dir)||fs.existsSync(path.join(dir,".pb-rogly-depot.json")))continue;
  const record=JSON.parse(fs.readFileSync(path.join(receipts,name)));
  const assets=record.files.filter(row=>dataFile.test(row.path));
  if(!assets.length || assets.some(row=>{
    const file=path.join(dir,row.path);
    const stat=fs.lstatSync(file,{throwIfNoEntry:false});
    return !stat?.isFile() || now-stat.ctimeMs<hour;
  }))continue;
  await release({action:"evict-depot-assets",key,rollbackId:backup?.[2]});
}

const layouts="/etc/playbound-master-layouts";
if(fs.existsSync(layouts))for(const name of fs.readdirSync(layouts).filter(n=>n.endsWith(".json"))){
  const key=name.slice(0,-5);
  if(!/^[a-z0-9-]+$/.test(key))continue;
  const dir=path.join(games,key);
  if(!fs.existsSync(dir) || fs.existsSync(path.join(dir,".pb-rogly-layout.json")))continue;
  const rows=JSON.parse(fs.readFileSync(path.join(layouts,name))).files;
  const first=rows[0] && fs.lstatSync(path.join(dir,rows[0].path),{throwIfNoEntry:false});
  if(first?.isFile() && now-first.ctimeMs>hour)await release({action:"evict-layout-assets",key});
}
