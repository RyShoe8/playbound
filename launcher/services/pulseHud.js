"use strict";
const path=require("node:path");
const os=require("node:os");
const {sampleCPU,cpuPercent}=require("./playExperience");
const {startCapture}=require("./sessionMetrics");

function createHud({BrowserWindow,screen},program,pid,options,ended){
  // Keep the display chosen at startup even if the pointer moves to Control Center.
  const initial=screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  function bounds({mode,corner}){
    const height={fps:42,graph:95,details:126}[mode];
    const width=mode==="fps"?148:268;
    const area=(screen.getAllDisplays().find(d=>d.id===initial.id) || screen.getPrimaryDisplay()).bounds;
    return {width,height,x:area.x+(corner.includes("left")?14:area.width-width-14),
      y:area.y+(corner.includes("bottom")?area.height-height-14:14)};
  }
  const hud=new BrowserWindow({
    ...bounds(options),
    frame:false,show:false,transparent:true,skipTaskbar:true,focusable:false,resizable:false,
    hasShadow:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
      preload:path.resolve(__dirname,"../renderer/pulsePreload.cjs")},
  });
  hud.setIgnoreMouseEvents(true);
  hud.setAlwaysOnTop(true,"floating");
  hud.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  hud.webContents.on("will-navigate",e=>e.preventDefault());
  let cpu,stop,last,ready=false;
  function render(){
    if(ready && last && !hud.isDestroyed())hud.webContents.send("pulse-frame",{...last,...options});
  }
  function close(){
    if(!hud.isDestroyed())hud.destroy();
    stop?.();
  }
  // The same capture and window survive every display adjustment.
  close.update=next=>{
    if(hud.isDestroyed())throw Error("The display has closed.");
    if(options.mode!==next.mode || options.corner!==next.corner)hud.setBounds(bounds(next));
    if(options.mode!==next.mode)cpu=undefined;
    options=next;
    render();
  };
  hud.on("closed",()=>stop?.());
  hud.webContents.on("render-process-gone",close);
  try{
    stop=startCapture(program,pid,data=>{
      if(hud.isDestroyed())return close();
      if(options.mode==="details"){
        const now=sampleCPU();
        data.cpu=cpu?cpuPercent(cpu,now):null;
        cpu=now;
        data.ram=Math.round(100*(1-os.freemem()/os.totalmem()));
      }
      last=data;
      render();
    },(result,problem)=>{
      if(!hud.isDestroyed())hud.destroy();
      ended(result,problem);
    });
    hud.loadFile(path.resolve(__dirname,"../renderer/pulseHud.html")).then(()=>{
      ready=true;
      render();
      if(!hud.isDestroyed())hud.showInactive();
    }).catch(close);
  }catch(error){close();throw error;}
  return close;
}
module.exports={createHud};
