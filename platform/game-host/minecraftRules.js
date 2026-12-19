import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";

// Only the operator's private staging recipe calls this. Never touch ops.json,
// permissions.json or networking, and never replace a manually maintained list.
export function minecraftRules(dir,bedrock,settings={}) {
  const properties=[];
  for(const [key,choices] of Object.entries({
    gamemode:["survival","creative","adventure"], difficulty:["peaceful","easy","normal","hard"]
  })){
    const value=settings[key];
    if(value===undefined)continue;
    if(!choices.includes(value))throw Error("Invalid Minecraft rule");
    properties.push(key+"="+value);
  }
  if(!bedrock)for(const key of ["pvp","spawn-monsters"]){
    if(settings[key]===undefined)continue;
    if(typeof settings[key]!=="boolean")throw Error("Invalid world rule");
    properties.push(key+"="+settings[key]);
  }
  const list=settings.allowedPlayers;
  if(list!==undefined && (typeof list!=="string" || list.length>1024))throw Error("Invalid allowlist");
  const managed=path.join(dir,".playbound-whitelist-managed");
  if(!list?.trim()){
    if(!bedrock && fs.existsSync(managed)) properties.push("white-list=true","enforce-whitelist=true");
    return properties;
  }
  const users=list==="-"?[]:list.split(",").map(raw=>{
    const entry=raw.trim();
    if(bedrock){
      if(!/^[A-Za-z0-9][A-Za-z0-9 _-]{0,15}$/.test(entry))throw Error("Invalid gamertag");
      return {name:entry,ignoresPlayerLimit:false};
    }
    const match=/^([A-Za-z0-9_]{1,16}):([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.exec(entry);
    if(!match)throw Error("Expected Minecraft name:UUID");
    return {name:match[1],uuid:match[2].toLowerCase()};
  });
  if(new Set(users.map(u=>(u.uuid||u.name).toLowerCase())).size!==users.length)throw Error("Duplicate player");
  const target=path.join(dir,bedrock?"allowlist.json":"whitelist.json");
  const previous=fs.lstatSync(target,{throwIfNoEntry:false});
  if(previous){
    if(!previous.isFile()||previous.nlink!==1||previous.size>65536)throw Error("Unsafe allowlist");
    const original=fs.readFileSync(target,"utf8");
    if(!Array.isArray(JSON.parse(original)))throw Error("Unexpected allowlist");
    const backup=target+".before-playbound";
    if(!fs.existsSync(backup))fs.writeFileSync(backup,original,{mode:0o600,flag:"wx"});
  }
  const temp=target+"."+randomUUID();
  fs.writeFileSync(temp,JSON.stringify(users),{flag:"wx",mode:0o600});
  if(!bedrock && !fs.existsSync(managed))fs.writeFileSync(managed,"1",{flag:"wx",mode:0o600});
  fs.renameSync(temp,target);
  if(!bedrock)properties.push("white-list=true","enforce-whitelist=true");
  return properties;
}
