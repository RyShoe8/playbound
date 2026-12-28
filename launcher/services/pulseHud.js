"use strict";
const path=require("node:path");
const os=require("node:os");
const {sampleCPU,cpuPercent}=require("./playExperience");
const {startCapture}=require("./sessionMetrics");

function createHud({BrowserWindow,screen},program,pid,options,ended){
  const {mode,corner,contrast}=options;
  const height={fps:42,graph:95,details:126}[mode];
  const width=mode==="fps"?148:268;
  const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds;
  const hud=new BrowserWindow({
    width,height,x:area.x+(corner.includes("left")?14:area.width-width-14),
    y:area.y+(corner.includes("bottom")?area.height-height-14:14),
    frame:false,show:false,transparent:true,skipTaskbar:true,focusable:false,resizable:false,
    hasShadow:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
      preload:path.resolve(__dirname,"../renderer/pulsePreload.cjs")},
  });
  hud.setIgnoreMouseEvents(true);
  hud.setAlwaysOnTop(true,"floating");
  hud.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  hud.webContents.on("will-navigate",e=>e.preventDefault());
  let cpu,stop;
  function close(){
    if(!hud.isDestroyed())hud.destroy();
    stop?.();
  }
  hud.on("closed",()=>stop?.());
  hud.webContents.on("render-process-gone",close);
  try{
    stop=startCapture(program,pid,data=>{
      if(hud.isDestroyed())return close();
      if(mode==="details"){
        const now=sampleCPU();
        data.cpu=cpu?cpuPercent(cpu,now):null;
        cpu=now;
        data.ram=Math.round(100*(1-os.freemem()/os.totalmem()));
      }
      hud.webContents.send("pulse-frame",{...data,mode,contrast});
    },result=>{
      if(!hud.isDestroyed())hud.destroy();
      ended(result);
    });
    hud.loadFile(path.resolve(__dirname,"../renderer/pulseHud.html")).then(()=>{
      if(!hud.isDestroyed())hud.showInactive();
    }).catch(close);
  }catch(error){close();throw error;}
  return close;
}
module.exports={createHud};
