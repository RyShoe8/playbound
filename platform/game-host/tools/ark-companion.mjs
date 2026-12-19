// Read only the fields needed by the owner panel. ASE binary layout reference:
// https://github.com/Qowyn/ark-savegame-toolkit and qowyn/ark-tools LatLonCalculator.
// Runs under the room UID with memory/time limits. Never evaluate save strings.
import fs from "node:fs";
import path from "node:path";
const invalid=()=>{throw Error("Unsupported or incomplete ARK save")};
function reader(buf){
  let at=0,table=null;
  const take=n=>{if(!Number.isSafeInteger(n)||n<0||at+n>buf.length)invalid();at+=n;return at-n};
  const int=()=>buf.readInt32LE(take(4)),float=()=>buf.readFloatLE(take(4));
  function count(max=1000000){const n=int();if(n<0||n>max)invalid();return n}
  function str(){
    const size=int();
    if(!size)return "";
    if(Math.abs(size)>1048576)invalid();
    const len=size<0?-size*2:size;
    const start=take(len);
    return buf.toString(size<0?"utf16le":"utf8",start,at-(size<0?2:1));
  }
  function name(){
    if(!table)return str();
    const text=table[int()-1];take(4);
    if(text==null)invalid();
    return text;
  }
  function seek(n){if(n<0||n>buf.length)invalid();at=n}
  function props(end,depth=0){
    const out=Object.create(null);
    for(let i=0;i<8192&&at<end;i++){
      const k=name();
      if(k==="None")return out;
      const type=name(),size=count(buf.length);
      take(4);
      const sub=["ByteProperty","StructProperty","ArrayProperty"].includes(type)?name():"";
      const next=at+(type==="BoolProperty"?1:size);
      if(next>end)invalid();
      if(type==="IntProperty"&&size===4)out[k]=int();
      if(type==="Int16Property"&&size===2)out[k]=buf.readInt16LE(take(2));
      if(type==="BoolProperty")out[k]=!!buf[take(1)];
      if(type==="FloatProperty"&&size===4)out[k]=float();
      if(type==="StrProperty"&&size<16384)out[k]=str().slice(0,128);
      if(type==="ObjectProperty"&&k==="MyCharacterStatusComponent"&&(size===4||size===8)){
        if(size===8)take(4);
        out[k]=int();
      }
      if(type==="StructProperty"&&k==="TribeData"&&!depth)out.tribe=props(next,1);
      if(type==="ArrayProperty"&&k==="TribeLog"&&sub==="StrProperty"){
        const n=count(10000);out.logs=[];
        for(let j=0;j<n;j++){
          const entry=str();
          if(j>=n-200)out.logs.push(entry.replace(/<[^>]{0,160}>/g,"").slice(0,360));
        }
      }
      if(at>next)invalid();
      seek(next);
    }
    return out;
  }
  function objects(base,tribe){
    const n=count(tribe?100:1500000), offsets=new Uint32Array(n), candidates=[];
    for(let i=0;i<n;i++){
      take(16);
      const cls=name(),item=int(),length=count(100);
      for(let j=0;j<length;j++)name();
      take(8);
      let lat=null,lon=null;
      if(int()){
        const x=float(),y=float();take(16);
        if(Number.isFinite(x)&&Number.isFinite(y)){lat=+(50+y/8000).toFixed(1);lon=+(50+x/8000).toFixed(1)}
      }
      const offset=base+count(buf.length);
      if(offset>buf.length||int()!==0)invalid();
      offsets[i]=offset;
      if(tribe||(!item&&/character/i.test(cls)&&!/statuscomponent|playerpawn/i.test(cls))){
        if(candidates.length>=150000)invalid();
        candidates.push({cls,i,lat,lon});
      }
    }
    function read(i){
      if(!Number.isInteger(i)||i<0||i>=n)return {};
      seek(offsets[i]);return props(offsets[i+1]??buf.length);
    }
    if(tribe){
      const p=read(0),t=p.tribe||p;
      if(typeof t.TribeName!=="string")invalid();
      return {name:t.TribeName,logs:(t.logs||[]).reverse()};
    }
    const tames=[];
    for(const {cls,i,lat,lon} of candidates){
      const p=read(i);
      if(!(p.TargetingTeam<0||p.TargetingTeam>=50000)||p.bIsDead||(!p.DinoID1&&!p.DinoID2&&!p.TamedName))continue;
      const status=read(p.MyCharacterStatusComponent);
      const species=cls.replace(/_C$/i,"").replace(/_Character_BP/i,"").replaceAll("_"," ").slice(0,90);
      tames.push({species,name:p.TamedName||species,lat,lon,tribe:p.TribeName||"",tamer:p.TamerString||"",
        imprint:p.ImprinterName||"",sex:p.bIsFemale?"Female":"Male",
        level:status.BaseCharacterLevel?(status.BaseCharacterLevel+(status.ExtraCharacterLevel||0)):null});
      if(tames.length>=2000)break;
    }
    return tames;
  }
  return {
    tribe(){if(int()!==1)invalid();return objects(0,true)},
    world(){
      const v=buf.readUInt16LE(take(2));
      if(v<6||v>9)invalid();
      if(v>=7)take(8);
      const names=count(buf.length),base=count(buf.length),resume=at;
      seek(names);table=Array.from({length:count(250000)},()=>str());seek(resume);
      take(v===9?8:4);
      for(let i=count();i--;)str();
      for(let i=count();i--;){
        str();for(let j=count();j--;)for(let k=count();k--;)take(count(buf.length)*4);
      }
      for(let i=count();i--;){take(4);for(let j=count();j--;)str()}
      return objects(base,false);
    }
  };
}
export const parseWorld=buf=>reader(buf).world();
export const parseTribe=buf=>reader(buf).tribe();

export function companion(root){
  if(fs.realpathSync(root)!==root||!fs.lstatSync(root).isDirectory())invalid();
  let budget=320*1024**2;
  function read(file,limit){
    const fd=fs.openSync(path.join(root,file),fs.constants.O_NOFOLLOW|fs.constants.O_RDONLY|fs.constants.O_NONBLOCK);
    try{
      const s=fs.fstatSync(fd);
      if(!s.isFile()||s.nlink!==1||s.size>Math.min(limit,budget)||s.uid!==process.getuid())invalid();
      budget-=s.size;
      const bytes=Buffer.alloc(s.size);
      for(let n=0;n<s.size;){const got=fs.readSync(fd,bytes,n,s.size-n,null);if(!got)invalid();n+=got}
      const after=fs.fstatSync(fd);
      if(after.size!==s.size||after.mtimeMs!==s.mtimeMs)invalid();
      return {bytes,at:s.mtime.toISOString()};
    }finally{fs.closeSync(fd)}
  }
  const files=fs.readdirSync(root),tribes=[],warnings=[];
  const result={tribes,warnings,tames:[],saved:null};
  if(files.includes("TheIsland.ark")){
    try{
      const world=read("TheIsland.ark",256*1024**2);
      result.tames=parseWorld(world.bytes);result.saved=world.at;
      if(result.tames.length===2000)warnings.push("Showing the first 2,000 tames.");
    }catch{warnings.push("World unavailable. Retry after saving. Supported: The Island, ASE formats 6–9, up to 256 MiB.")}
  }else warnings.push("Waiting for the first The Island save.");
  const list=files.filter(s=>/^\d{1,20}\.arktribe$/.test(s));
  if(list.length>32)warnings.push("Showing up to 32 tribes.");
  let remaining=600;
  for(const file of list.slice(0,32)){
    try{
      const record=read(file,4*1024**2),tribe=parseTribe(record.bytes);
      const logs=tribe.logs.slice(0,Math.min(100,remaining));
      remaining-=logs.length;
      tribes.push({name:tribe.name,logs,at:record.at});
    }catch{warnings.push("A tribe file could not be read.")}
  }
  return result;
}
