"use strict";
const path=require("node:path");
const fs=require("node:fs/promises");
const {steamAppState}=require("./steamPrerequisites");

// Never take a launch path or protocol from the renderer. Probe exact vendor
// locations under Program Files only, and let Steam resolve its own app.
const utilities=[
  ["handheld","Handheld Companion","Handheld Companion/HandheldCompanion.exe"],
  ["legion","Legion Space","Lenovo/LegionSpace/LegionSpace.exe"],
  ["aya","AYASpace","AYASpace/AYASpace.exe"],
  ["onex","OneXConsole","ONE-NETBOOK/OneXConsole/OneXConsole.exe"],
  ["msi","MSI Center M","MSI/MSI Center M/MSI Center M.exe"],
  ["armoury","Armoury Crate","ASUS/ARMOURY CRATE Service/ArmouryCrate.exe"],
];
async function tools(roots,programFiles=process.env.ProgramFiles){
  if(process.platform!=="win32")return [];
  const result=[];
  if(steamAppState("993090",roots).installed)result.push({id:"scaling",label:"Lossless Scaling"});
  if(programFiles && path.isAbsolute(programFiles)){
    for(const [id,label,relative] of utilities){
      const file=path.join(programFiles,relative);
      if(await fs.lstat(file).then(s=>s.isFile(),()=>false))result.push({id,label,file});
    }
  }
  return result;
}
async function deviceTools(roots,shell,id){
  const available=await tools(roots);
  if(!id)return available.map(({id,label})=>({id,label}));
  const tool=available.find(t=>t.id===id);
  if(!tool)throw Error("Tool no longer installed.");
  if(tool.id==="scaling")return shell.openExternal("steam://rungameid/993090");
  const error=await shell.openPath(tool.file);
  if(error)throw Error("Could not open "+tool.label);
}
module.exports={deviceTools};
