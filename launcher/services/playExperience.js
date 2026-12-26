"use strict";
const {execFile} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {gameImages, gameplayWindowPath, matchesClient} = require("./main/gameplayPresence");

function windowTarget(slug, launch, storePath) {
  if (!launch?.child?.pid) return { pid: 0, exe: storePath };
  if (launch.probeGameplayClient === true && !launch.custom) {
    const [image] = gameImages(slug, launch.gameplayClients, true);
    if (image && !matchesClient([image], launch.executable)) {
      // The launcher PID belongs to the patcher. Require the same exact-path,
      // native-layout checks as a store game for its replacement process.
      return { pid: 0, exe: gameplayWindowPath(launch.executable, image) };
    }
  }
  return { pid: launch.child.pid, exe: launch.executable };
}

function sampleCPU(cpus=os.cpus()){
  let idle=0,total=0;
  for(const {times} of cpus){
    idle+=times.idle;
    total+=times.idle+times.user+times.nice+times.sys+times.irq;
  }
  return {idle,total};
}
function cpuPercent(before,after){
  const span=after.total-before.total, idle=after.idle-before.idle;
  if(span<=0||idle<0||idle>span)return null;
  return Math.round(100*(span-idle)/span);
}
function preferences(value = {}) {
  return {...require("./transferPolicy").limits(value),quiet:value.quiet !== false, curtain:value.curtain !== false,
    tv:value.tv === true, returnTV:value.returnTV !== false, hold:value.hold === true,
    pad:value.pad !== false, swapPad:value.swapPad === true, pulse:value.pulse !== false,
    gameMenuButton:value.gameMenuButton === 8 ? 8 : 9,
    gameMenuHold:[500,1000,1500].includes(value.gameMenuHold) ? value.gameMenuHold : 700};
}
function profile(value = {}) {
  return {quiet:["normal","quiet"].includes(value.quiet) ? value.quiet : "default",
    display:["fit","fill","integer"].includes(value.display) ? value.display : "native",
    monitor:Number.isInteger(value.monitor) && value.monitor>=0 && value.monitor<16 ? value.monitor : 0};
}
function key(slug,edition) {
  if (![slug,edition || "official"].every(v=>typeof v==="string" && /^[\w.-]{1,180}$/.test(v))) throw Error("Invalid game selection");
  return slug+":"+(edition||"official");
}
function vendorFor(local,meta,edition){
  const selected=local?.editions?.[edition||local?.editionSlug||"default"];
  const name=String(selected?.store||selected?.provider||selected?.editionName||local?.store||local?.provider||local?.editionName||meta?.store||"").trim().toLowerCase();
  return new Map([["ea","ea"],["ea app","ea"],["origin","ea"],["ubisoft","ubisoft"],["ubisoft connect","ubisoft"],["uplay","ubisoft"],["battle.net","blizzard"],["battlenet","blizzard"],["blizzard","blizzard"],["gog","gog"],["rockstar","rockstar"]]).get(name)||"none";
}
function createExperience({loadSettings,saveSettings,windowForGame,screen,queue,installed,entry,launches}) {
  const transfer=require("./transferPolicy").transfers(()=>loadSettings().playExperience);
  let sample;
  const sessions = new Map();
  const snapshots = new Map();
  const storePaths = new Map();
  const pending=new Map(), previews=new Map();
  function prepare(slug,edition,local,meta){
    const vendor=vendorFor(local,meta,edition);
    if(vendor!=="none"&&quiet(slug,edition))pending.set(slug,{vendor,at:Date.now()});
    else pending.delete(slug);
  }
  let holdWhilePlaying, pulseEnabled;
  const prefs = () => preferences(loadSettings().playExperience);
  const getPulseEnabled = () => pulseEnabled ??= prefs().pulse;
  // The same scheduled job may come due many times while a game is open.
  // Only retain one callback, and let exit/save handling finish its turn first.
  const deferred = new Set();
  function deferDuringPlay(job){
    if(!transfer.pulseActive())return false;
    deferred.add(job);
    return true;
  }
  function resumeDeferred(){
    if(!deferred.size || transfer.pulseActive())return;
    setImmediate(()=>{
      if(transfer.pulseActive())return;
      for(const job of deferred){
        deferred.delete(job);
        Promise.resolve().then(job).catch(err=>console.warn("[launcher background]",err.message));
      }
    });
  }
  const get = (slug,ed) => { try {return profile(loadSettings().gameExperience?.[key(slug,ed)]);}catch{return profile();} };
  const quiet = (slug,ed) => {
    const choice=get(slug,ed).quiet;
    return choice==="default" ? prefs().quiet : choice==="quiet";
  };
  const send = data => {
    const w=windowForGame();
    if (w && !w.isDestroyed()) w.webContents.send("play-experience",data);
  };
  function windowAction(slug, action, display = "native", monitor = 0) {
    const store=action==="watch"?pending.get(slug):null;
    if(action==="watch")pending.delete(slug);
    const {pid,exe}=windowTarget(slug,launches().get(slug),storePaths.get(slug));
    if (!pid) display="native";
    if (process.platform!=="win32" || !exe || !path.isAbsolute(exe) || !/\.exe$/i.test(exe)) return Promise.resolve(false);
    const script=[process.resourcesPath&&path.join(process.resourcesPath,"scripts","game-window.ps1"),
      path.join(__dirname,"../resources/scripts/game-window.ps1")].find(p=>p&&path.isAbsolute(p)&&fs.existsSync(p));
    if (!script) return Promise.resolve(false);
    const powershell=path.join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
    const flags=store && Date.now()-store.at<120000 ? [store.vendor,String(store.at)] : [];
    return new Promise(resolve=>execFile(powershell,["-NoProfile","-NonInteractive","-ExecutionPolicy","RemoteSigned","-File",script,
      String(pid),exe,action,display,String(monitor),...flags],{windowsHide:true,timeout:action==="preview"?4600:18000,maxBuffer:192000},
      (error,out)=>{
        if(action==="preview")return resolve(!error&&out.trim().startsWith("/9j/")?"data:image/jpeg;base64,"+out.trim():null);
        resolve(!error && out.trim()==="ready");
      }));
  }
  function start(slug,edition,store=false,storePath=null,browser=false) {
    if(sessions.has(slug)) return;
    const session={slug,edition,start:Date.now(),store,browser};
    sessions.set(slug,session);
    const settings=loadSettings();
    if(sessions.size===1){
      pulseEnabled=settings.playExperience?.pulse!==false;
      transfer.setPlaying(true,pulseEnabled);
      send({type:"pulse-activity",playing:true});
    }
    if(browser)return;
    const id=slug+":"+(edition||"official");
    snapshots.set(slug,{...profile(settings.gameExperience?.[id]),options:settings.launchOptions?.[id]||{},
      graphics:settings.graphicsEnhancements?.[id]});
    const p=get(slug,edition);
    if(store && storePath && path.isAbsolute(storePath))storePaths.set(slug,storePath);
    void windowAction(slug,"watch",store?"native":p.display,p.monitor).then(visible=>{
      if(sessions.get(slug)===session)send({slug,phase:visible?"visible":"running"});
    });
  }
  function end(slug, activeMs) {
    const session=sessions.get(slug);
    if(!session) return;
    sessions.delete(slug);storePaths.delete(slug);
    if(!sessions.size){
      transfer.setPlaying(false);
      resumeDeferred();
      send({type:"pulse-activity",playing:false});
    }
    const snapshot=snapshots.get(slug);snapshots.delete(slug);
    const duration=Math.max(0,session.browser ? activeMs : Date.now()-session.start);
    if(duration>=30000)try {
      const s=loadSettings(), k=key(slug,session.edition);
      const old=s.localPlayHistory?.[k];
      s.localPlayHistory={...s.localPlayHistory,[k]:{last:Date.now(),plays:(old?.plays||0)+1,ms:(old?.ms||0)+duration}};
      if(session.browser){
        const recent=s.recentlyPlayed?.[slug];
        s.recentlyPlayed={...s.recentlyPlayed,[slug]:{...recent,lastPlayed:new Date().toISOString(),
          launchCount:Number(recent?.launchCount||0)+1}};
      } else s.workingExperience={...s.workingExperience,[k]:snapshot};
      saveSettings(s);
    } catch { /* A history write must never block exit or save sync. */ }
    send({slug,phase:"ended"});
    const w=windowForGame();
    if(w && !w.isDestroyed() && !sessions.size && w.isFullScreen() && prefs().returnTV) w.show();
  }
  async function command(action,data={}) {
    if(action==="pulse-enabled")return getPulseEnabled();
    if(action==="gpu")return require("./gameMetrics").gpu();
    if(action==="fps"){
      const {pid}=windowTarget(data.slug,launches().get(data.slug));
      if(!sessions.has(data.slug)||!pid)return null;
      return require("./gameMetrics").sampleFps(pid).catch(()=>null);
    }
    if(action==="preview"){
      const session=sessions.get(data.slug);
      if(!session)return null;
      if(previews.has(session))return previews.get(session);
      const job=windowAction(data.slug,"preview").then(jpeg=>sessions.get(data.slug)===session?jpeg:null).finally(()=>previews.delete(session));
      previews.set(session,job);
      return job;
    }
    if(action==="metrics"){
      const current=sampleCPU();
      const cpu=sample?cpuPercent(sample,current):null;
      sample=current;
      return {cpu,memory:Math.round(100*(1-os.freemem()/os.totalmem())),paused:transfer.paused(),
        sessions:[...sessions.keys()],queue:queue()};
    }
    const s=loadSettings();
    if(action==="preferences"){
      const previous=preferences(s.playExperience);
      s.playExperience=preferences({...previous,...data});
      saveSettings(s);
      transfer.configure(s.playExperience,Object.hasOwn(data,"rate"));
      holdWhilePlaying=s.playExperience.hold;
      pulseEnabled=s.playExperience.pulse;
      if(previous.pulse!==pulseEnabled){
        resumeDeferred();
        send({type:"pulse-preference",enabled:pulseEnabled});
      }
      return s.playExperience;
    }
    if(action==="tv"){
      const w=windowForGame();
      if(!w||w.isDestroyed())return false;
      if(data.enabled){w.show();w.focus();}
      w.setFullScreen(!!data.enabled);
      return true;
    }
    if(action==="focus"){
      if(!sessions.has(data.slug))return false;
      return windowAction(data.slug,"focus");
    }
    if(action==="pause"){transfer.pause(data.paused);return transfer.paused();}
    if(action==="status"){
      sample=sampleCPU();
      const memory={free:os.freemem(),total:os.totalmem()};
      const w=windowForGame();
      const current=preferences(s.playExperience);
      pulseEnabled=current.pulse;
      return {prefs:current,launcherHidden:!!w && !w.isDestroyed() && w.isVisible?.()===false,
        paused:transfer.paused(),queue:queue(),win:process.platform==="win32",
        memory: Math.round(100*(1-memory.free/memory.total)),cores:os.availableParallelism(),
        sessions:[...sessions.values()].map(x=>({...x,title:entry(x.slug)?.title||installed()[x.slug]?.title||x.slug,
          focus:process.platform==="win32"&&Boolean(windowTarget(x.slug,launches().get(x.slug),storePaths.get(x.slug)).exe)})),history:s.localPlayHistory||{}};
    }
    if(!["profile","restore","read"].includes(action)) throw Error("Unsupported action");
    const k=key(data.slug,data.edition);
    if(action==="profile"||action==="restore"){
      if(!Object.hasOwn(installed(),data.slug)) throw Error("Install this game first.");
      const next=action==="restore"?s.workingExperience?.[k]:data;
      if(!next) throw Error("No previous launch profile.");
      if(action==="restore" && next.options){
        s.launchOptions={...s.launchOptions,[k]:next.options};
        s.graphicsEnhancements={...s.graphicsEnhancements};
        if(typeof next.graphics==="boolean")s.graphicsEnhancements[k]=next.graphics;
        else delete s.graphicsEnhancements[k];
      }
      s.gameExperience={...s.gameExperience,[k]:profile(next)};
      saveSettings(s);
    }
    return {profile:get(data.slug,data.edition),previous:!!s.workingExperience?.[k],history:s.localPlayHistory?.[k],
      windows:process.platform==="win32",monitors:screen().getAllDisplays().map(x=>x.label||x.size.width+" × "+x.size.height)};
  }
  return {running:slug=>sessions.has(slug),prepare,prefs,quiet,start,end,send,command,transfer,deferDuringPlay,
    pulseEnabled:getPulseEnabled,
    playing:()=>sessions.size>0,holding:()=>sessions.size>0 && (holdWhilePlaying ??= prefs().hold)};
}
module.exports={vendorFor,sampleCPU,cpuPercent,createExperience,preferences,profile,key,windowTarget};
