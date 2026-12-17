"use strict";
const crypto = require("node:crypto");
const { BrowserWindow } = require("electron");

// JKHub issues session-specific download links. Let the site create these normally.
// An isolated browser has no launcher preload, login cookies or filesystem APIs.
module.exports = function download(pack, destination, progress) {
  return new Promise((resolve,reject)=>{
    const win=new BrowserWindow({show:false,width:900,height:720,title:"PlayBound | JKHub",
      webPreferences:{partition:"jk-"+crypto.randomUUID(),sandbox:true,contextIsolation:true,
        nodeIntegration:false,backgroundThrottling:false,webSecurity:true}});
    const wc=win.webContents, ses=wc.session;
    ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
    ses.setPermissionCheckHandler(()=>false);
    wc.setWindowOpenHandler(()=>({action:"deny"}));
    const allowed=url=>{try{return new URL(url).origin==="https://jkhub.org";}catch{return false;}};
    for(const name of ["will-navigate","will-redirect"])wc.on(name,(event,url)=>{
      if(!allowed(url))event.preventDefault();
    });
    let active,done=false,busy=false;
    const timeout=setTimeout(()=>finish(Error("JKHub did not start the download. Try again.")),180000);
    const reveal=setTimeout(()=>{if(!done&&!active)win.show();},15000);
    function finish(error){
      if(done)return;
      done=true;
      clearTimeout(timeout);
      clearTimeout(reveal);
      clearInterval(poll);
      ses.removeListener("will-download",onDownload);
      if(!win.isDestroyed())win.destroy();
      if(error)reject(error);else resolve();
    }
    function onDownload(event,item,source){
      if(active || source!==wc || !/^https:\/\/(?:files\.)?jkhub\.org\//i.test(item.getURL()) ||
        item.getFilename().toLowerCase()!==pack.filename.toLowerCase() ||
        item.getTotalBytes()>pack.bytes){
        event.preventDefault();
        if(!active)finish(Error("Unexpected JKHub file. Check for a PlayBound update."));
        return;
      }
      active=item;
      clearTimeout(timeout);
      win.hide();
      item.setSavePath(destination);
      item.on("updated",()=>{
        const received=item.getReceivedBytes();
        if(received>pack.bytes)return item.cancel();
        progress({phase:"downloading",received,total:pack.bytes,percent:100*received/pack.bytes});
      });
      item.once("done",(_e,status)=>finish(status==="completed"?null:Error("JKHub download "+status)));
    }
    ses.on("will-download",onDownload);
    win.on("closed",()=>{if(!done){active?.cancel();finish(Error("JKHub download cancelled"));}});
    // Never click verification screens, consent prompts, ads or alternative packages.
    const poll=setInterval(async()=>{
      if(done||busy||active||!allowed(wc.getURL()))return;
      busy=true;
      try{
        const href=await wc.executeJavaScript('('+select.toString()+')('+JSON.stringify(pack.url)+','+JSON.stringify(pack.filename)+')',true);
        if(typeof href==="string" && allowed(href) && new URL(href).pathname===new URL(pack.url).pathname &&
          new URL(href).searchParams.get("do")==="download" && !active)wc.downloadURL(href);
      }catch{/* A full navigation replaces the JS context. */}
      finally{busy=false;}
    },500);
    win.loadURL(pack.url).catch(()=>{if(!active)finish(Error("Could not open JKHub."));});
  });
};

function select(page,filename){
  if(document.readyState!=="complete" || location.pathname!==new URL(page).pathname)return;
  for(const a of document.links){
    const url=new URL(a.href,location.href);
    if(url.origin!==location.origin || url.pathname!==location.pathname || url.searchParams.get("do")!=="download")continue;
    if(a.innerText.trim()==="Download" && (a.closest("li")?.querySelector("h4")?.textContent.trim()===filename ||
        (filename==="ladder_music.zip" && url.searchParams.get("r")==="80467"))){
      if(!a.dataset.pbSelected){a.dataset.pbSelected="1";return a.href;}
      return;
    }
  }
  if(window.pbRequested)return;
  const button=Array.from(document.links).find(a=>a.innerText.trim()==="Download this file" && a.origin===location.origin && a.pathname===location.pathname && new URL(a.href).searchParams.get("do")==="download");
  if(button && (filename!=="ladder_music.zip" || button.getAttribute("role")==="button")){
    // Wait until JKHub hydrates the single-file link. Some releases retain a plain URL.
    if(!new URL(button.href).searchParams.has("csrfKey") && filename!=="ladder_music.zip" && performance.now()<5500)return;
    window.pbRequested=true;
    if(filename==="ladder_music.zip")button.click();
    else return button.href;
  }
}
