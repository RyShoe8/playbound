"use strict";
// Only capture known settings, never directories, game saves or executable files.
const path=require("node:path");
const fs=require("node:fs");
const crypto=require("node:crypto");
const {applies,expandPath,defaultRoots}=require("./launchFixes/catalogFixes");
const MAX=1024*1024;
const hash=value=>crypto.createHash("sha256").update(value).digest("hex");
function below(root,file){
  if(!root||!path.isAbsolute(root))return false;
  const rel=path.relative(root,file);
  return !!rel&&!rel.startsWith("..")&&!path.isAbsolute(rel);
}
function targets(slug,edition,info,fixes){
  if(!info?.dir||!path.isAbsolute(info.dir))return [];
  const roots=defaultRoots();
  const exeDir=info.exe?path.dirname(info.exe):info.dir;
  const explicit=[];
  if(slug==="unknown-horizons")explicit.push(require("./unknownHorizonsSettings").userConfigPath());
  if(slug==="openciv3")explicit.push(require("../openciv3Display").overridePath(info.exe||info.dir));
  if(slug==="outrun")explicit.push(require("../outrunDisplay").findOutrunSettings([info.dir,exeDir]));
  if(slug==="arma-cold-war-assault-remastered"){
    for(const name of ["ColdWarAssault.cfg","Flashpoint.cfg","ArmA.cfg"])explicit.push(path.join(info.dir,name));
  }
  const files=new Set(explicit.filter(Boolean));
  const normalize=value=>value.toLowerCase().replace(/[^a-z0-9]/g,"");
  const gameFolder=normalize(slug);
  for(const rule of fixes?.configs||[]){
    if(!["ini-set","json-merge","hardware-defaults"].includes(rule.writer)||!applies(rule,{editionSlug:edition}))continue;
    for(const raw of [rule.path].flat()){
      if(typeof raw!=="string"||raw.split(/[\\/]/).includes(".."))continue;
      for(const file of expandPath(raw,{roots,exeDir,installDir:info.dir})){
        if(!/\.(ini|cfg|json|xml)$/i.test(file)||!/(video|graphic|setting|display|config|resolution|engine|options)/i.test(path.basename(file)))continue;
        const nested=[roots.APPDATA,roots.LOCALAPPDATA,roots.DOCUMENTS].some(base=>
          gameFolder.length>=3&&below(base,file)&&
          path.relative(base,path.dirname(file)).split(path.sep).some(part=>normalize(part)===gameFolder));
        if(below(info.dir,file)||nested)files.add(file);
      }
    }
  }
  return [...files].filter(file=>path.isAbsolute(file)&&!file.includes("\0")&&!file.slice(path.parse(file).root.length).includes(":")).slice(0,8);
}
function safeDir(dir){
  for(let p=dir;;p=path.dirname(p)){
    const stat=fs.lstatSync(p);
    if(!stat.isDirectory()||stat.isSymbolicLink())throw Error("Linked settings folders cannot be restored.");
    if(path.dirname(p)===p)break;
  }
}
function read(file){
  safeDir(path.dirname(file));
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.nlink!==1||stat.size>MAX||!stat.size)throw Error("Unsupported settings file.");
  const fd=fs.openSync(file,"r");
  try{
    const opened=fs.fstatSync(fd);
    if(stat.dev!==opened.dev||stat.ino!==opened.ino||opened.size!==stat.size)throw Error("Settings changed.");
    const buf=Buffer.alloc(stat.size);
    if(fs.readSync(fd,buf)!==stat.size)throw Error("Settings changed.");
    return buf;
  }finally{fs.closeSync(fd);}
}
function atomic(file,data){
  const tmp=path.join(path.dirname(file),".pb-settings-"+crypto.randomUUID());
  fs.writeFileSync(tmp,data,{flag:"wx",mode:0o600});
  try{fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function archive(userData,slug,edition,info,fixes){
  const root=path.join(userData,"display-history");
  const entries=targets(slug,edition,info,fixes).map(file=>{
    const id=hash(JSON.stringify([slug,edition,file]));
    return {file,id,dest:path.join(root,id+".json")};
  });
  function history(dest){
    if(!fs.existsSync(dest))return [];
    safeDir(root);
    const stat=fs.lstatSync(dest);
    if(!stat.isFile()||stat.nlink!==1||stat.size>5*MAX)throw Error("Invalid settings archive.");
    const list=JSON.parse(fs.readFileSync(dest,"utf8"));
    if(!Array.isArray(list)||list.length>3)throw Error("Invalid settings archive.");
    return list;
  }
  function save(entry,bytes){
    const digest=hash(bytes);
    const previous=history(entry.dest);
    if(previous[0]?.digest===digest)return;
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    safeDir(root);
    const current={digest,at:Date.now(),content:bytes.toString("base64")};
    atomic(entry.dest,JSON.stringify([current,...previous.filter(x=>x.digest!==digest)].slice(0,3)));
  }
  return {
    capture(){
      for(const entry of entries)try{save(entry,read(entry.file));}catch(err){
        if(err.code!=="ENOENT")console.warn("[display] Could not snapshot settings for",slug);
      }
    },
    list(){
      return entries.flatMap(({file,id,dest})=>{
        try{
          const current=hash(read(file));
          return history(dest).map(({digest,at})=>({id,digest,at,current:current===digest,name:path.basename(file)}));
        }catch{return [];}
      });
    },
    restore(id,digest){
      const entry=entries.find(e=>e.id===id);
      if(!entry)throw Error("This configuration no longer belongs to the installed edition.");
      const record=history(entry.dest).find(row=>row.digest===digest);
      if(!record)throw Error("Refresh the settings history.");
      const bytes=Buffer.from(record.content,"base64");
      if(!bytes.length||bytes.length>MAX||hash(bytes)!==digest)throw Error("Damaged settings snapshot.");
      const current=read(entry.file);
      save(entry,current);
      if(!current.equals(read(entry.file)))throw Error("The game changed its configuration. Close it and retry.");
      atomic(entry.file,bytes);
    }
  };
}
module.exports={archive,targets};
