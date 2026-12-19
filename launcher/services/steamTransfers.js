"use strict";
const path=require("node:path");
const fs=require("node:fs/promises");
const {acfValue}=require("./steamPrerequisites");

// Consult only the Steam staging directory. Don't walk the installed library,
// expose local paths, read login data or claim that a queued transfer is active.
async function stagedDownloads(roots){
  const result=new Map();
  for(const root of roots){
    const apps=path.join(root,"steamapps");
    const dir=path.join(apps,"downloading");
    const entries=await fs.readdir(dir,{withFileTypes:true}).catch(()=>[]);
    for(const item of entries.slice(0,100)){
      if(!item.isDirectory()||!/^[1-9]\d{0,9}$/.test(item.name)||result.has(item.name))continue;
      const name=path.join(apps,"appmanifest_"+item.name+".acf");
      try{
        const info=await fs.lstat(name);
        if(!info.isFile()||info.size>512*1024)continue;
        const raw=await fs.readFile(name,"utf8");
        if(acfValue(raw,"appid")!==item.name)continue;
        const total=Number(acfValue(raw,"BytesToDownload"));
        const received=Number(acfValue(raw,"BytesDownloaded"));
        if(!Number.isSafeInteger(total)||!Number.isSafeInteger(received)||received<0||received>=total)continue;
        result.set(item.name,{title:(acfValue(raw,"name")||"Steam app "+item.name).slice(0,160),received,total});
      }catch{ /* Steam may finish or move a download during a refresh. */ }
    }
  }
  return [...result.values()];
}
module.exports={stagedDownloads};
