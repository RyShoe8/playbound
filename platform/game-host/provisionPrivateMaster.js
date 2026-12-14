import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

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
  return {sha256:catalog.sha256,provider:catalog.games[slug]};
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
export async function provisionPrivateMaster(gamesRoot,slug) {
  const record=provisionableMaster(slug);
  if(!record)return false;
  const dir=path.join(gamesRoot,slug);
  if(pending.has(dir))return pending.get(dir);
  if(fs.existsSync(dir))return false;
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
