"use strict";
const path=require("node:path");
const crypto=require("node:crypto");
const fs=require("node:fs/promises");
const {promisify}=require("node:util");
const run=promisify(require("node:child_process").execFile);
const {pathToFileURL}=require("node:url");
const shared=name=>import(pathToFileURL(path.resolve(__dirname,"../renderer/library-owned",name+".mjs")).href)
  .catch(()=>import(pathToFileURL(path.resolve(__dirname,"../../platform/public/library-owned",name+".mjs")).href));

async function readFile(file){
  const stat=await fs.lstat(file).catch(()=>null);
  if(!stat?.isFile()||stat.size>12000000)return null;
  return fs.readFile(file,"utf8");
}
function roots(app){
  const dirs=[path.join(app.getPath("appData"),"heroic","store_cache")];
  if(process.platform==="linux")dirs.push(path.join(app.getPath("home"),".var/app/com.heroicgameslauncher.hgl/config/heroic/store_cache"));
  return dirs;
}
const libraryHelper=app=>path.join(app.isPackaged?process.resourcesPath:path.resolve(__dirname,"../resources"),"scripts","PlayBound.GalaxyLibrary.exe");
/** Owned games as the Amazon Games app keeps them on this PC, Prime claims included. */
async function amazon(app){
  const missing="Open the Amazon Games app on this PC and sign in there first, then try again.";
  if(process.platform!=="win32")throw Error("Amazon Games can only be read on Windows.");
  const {stdout}=await run(libraryHelper(app),["--amazon"],{windowsHide:true,timeout:15000,maxBuffer:12000000})
    .catch(()=>{throw Error("Couldn’t read the Amazon Games library. Close the Amazon Games app and try again.");});
  if(!stdout)throw Error(missing);
  const library=JSON.parse(stdout);
  if(!library.games.length)throw Error(missing);
  return library;
}
async function galaxy(app,achievements=false){
  if(process.platform!=="win32")return null;
  const helper=libraryHelper(app);
  try{
    const {stdout}=await run(helper,achievements?["--achievements"]:[],{windowsHide:true,timeout:15000,maxBuffer:12000000});
    if(!stdout)return {issue:"GOG Galaxy hasn’t saved a library on this PC."};
    return {name:"galaxy.json",text:stdout};
  }catch(error){
    const issues={ENOENT:"The Galaxy helper is missing. Update PlayBound or use a Heroic export.",
      1:"Couldn’t read the Galaxy database. Finish syncing Galaxy and try again.",
      2:"Galaxy has multiple accounts. Import a single account with Playnite instead.",
      3:"No licensed games found in Galaxy.",4:"Galaxy returned an incomplete list. Refresh Galaxy first."};
    return {issue:issues[error.code]||"Galaxy didn’t finish reading your library."};
  }
}
// Catalog metadata can survive a sign-out. It provides candidate releases,
// never license evidence. Only the user's explicit selections can be saved.
function epicCandidates(encoded){
  const rows=JSON.parse(Buffer.from(encoded,"base64").toString("utf8"));
  const unique=new Map();
  for(const game of rows){
    const labels=new Set((game?.categories||[]).map(c=>c.path));
    if(!labels.has("games") || game.mainGameItem?.id ||
      ["addons","digitalextras","dlc","demos","trials"].some(tag=>labels.has(tag)) ||
      typeof game.title!=="string" || !game.title.trim() ||
      /\b(trial|demo|soundtrack|editor|playtest|test server|dlc)\b/i.test(game.title))continue;
    const releases=game.releaseInfo?.filter(r=>r.platform?.includes("Windows"))||[];
    if(releases.length!==1)continue;
    const id=releases[0].appId;
    const parts=[game.namespace,game.id,id];
    if(!parts.every(v=>typeof v==="string"&&/^[\w-][\w.-]{0,127}$/.test(v)))continue;
    const cover=game.keyImages?.find(img=>img.type==="DieselGameBoxTall")?.url;
    unique.set(id,{store:"Epic",id,title:game.title.trim(),epicArtifact:parts.join(":"),
      ...(/^https:\/\/(?:cdn\d*\.unrealengine\.com|(?:store|cdn\d*)\.epicgames\.com)\//i.test(cover)?{coverUrl:cover.split("?")[0]}:{})});
  }
  return {source:"epic-reviewed",games:[...unique.values()].sort((a,b)=>a.title.localeCompare(b.title))};
}
async function epicCatalog(){
  if(process.platform!=="win32"||!process.env.ProgramData)return null;
  const text=await readFile(path.join(process.env.ProgramData,"Epic","EpicGamesLauncher","Data","Catalog","catcache.bin"));
  return text&&epicCandidates(text);
}
async function readLocal(app){
  const files=[];
  const playnite=await readFile(path.join(app.getPath("appData"),"PlayBoundLibrary","playnite.json"));
  if(playnite)files.push({name:"playnite.json",text:playnite});
  for(const name of ["gog_library.json","legendary_library.json","nile_library.json"]){
    for(const dir of roots(app)){
      const text=await readFile(path.join(dir,name)).catch(()=>null);
      if(text){files.push({name,text});break;}
    }
  }
  try{
    const parsed=await epicCatalog();
    if(parsed?.games.length)files.push({name:"epic-reviewed.json",text:JSON.stringify(parsed)});
  }catch{files.push({issue:"Couldn’t read the Epic catalog. Try a Heroic or Legendary import."});}
  const result=await galaxy(app);
  if(result)files.push(result);
  return files;
}
async function gogAwards(app){
  const {heroicGogProgress}=await shared("gamingProfile");
  for(const dir of roots(app)){
    const library=await readFile(path.join(dir,"gog_library.json"));
    const cache=await readFile(path.join(dir,"gog_achievements.json"));
    if(library&&cache)return heroicGogProgress(JSON.parse(library),JSON.parse(cache));
  }
  throw Error("Open your GOG games in Heroic and refresh their achievements first.");
}
async function legendary(dialog){
  // The user picks their installed tool locally. The renderer cannot supply
  // a path or arguments. Legendary itself owns sign-in and all credentials.
  const {filePaths,canceled}=await dialog.showOpenDialog({title:"Choose your installed Legendary CLI",properties:["openFile"]});
  const exe=filePaths[0];
  if(canceled||!exe||!/^legendary(?:\.exe)?$/i.test(path.basename(exe))||!path.isAbsolute(exe)||!(await fs.lstat(exe)).isFile())
    throw Error("Choose the Legendary executable you installed.");
  const {response}=await dialog.showMessageBox({type:"question",buttons:["Cancel","Read library"],defaultId:0,cancelId:0,
    message:"Run your local copy of Legendary to list Epic games?",detail:exe+"\nOnly continue if you trust this program and you’re signed into your own Epic account."});
  if(response!==1)throw Error("Canceled.");
  const {stdout}=await run(exe,["list","--json"],{timeout:60000,maxBuffer:64000000,windowsHide:true}).catch(()=>{
    throw Error("Legendary couldn’t list your games. Check that you’re signed in to Epic in Legendary.");
  });
  const {parseLibraryFile}=await shared("owned");
  const body=parseLibraryFile(stdout,"legendary.json");
  return {name:"legendary.json",text:JSON.stringify(body)};
}
const fingerprint=token=>crypto.createHash("sha256").update("store-device:"+token).digest("hex");
function controller({loadSettings,saveSettings,request,inventory,name,open,app,onChanged}){
  let busy=false,reported="",lastSync=0;
  const send=body=>request("/api/library/store-devices",body?{method:"POST",body,timeoutMs:15000}:{timeoutMs:12000});
  const current=token=>token&&loadSettings().launcherToken===token;
  const list=async()=>{
    const result=await send();
    const {launcherToken,storeDevice}=loadSettings();
    return {...result,local:launcherToken&&storeDevice?.owner===fingerprint(launcherToken)?storeDevice.id:null};
  };
  async function enable(){
    const token=loadSettings().launcherToken;
    if(!token)throw Error("Sign in to PlayBound first.");
    const installed=inventory();
    const reply=await send({action:"enroll",name:name().slice(0,100),installed});
    if(!reply.id||!current(token))throw Error("Couldn’t connect this computer.");
    saveSettings({...loadSettings(),storeDevice:{owner:fingerprint(token),id:reply.id}});
    reported=JSON.stringify(installed);
    return list();
  }
  async function poll(){
    const {launcherToken:token,storeDevice:pc}=loadSettings();
    if(busy||!token||!pc?.id||pc.owner!==fingerprint(token))return;
    busy=true;
    try{
      const installed=inventory();
      const digest=JSON.stringify(installed);
      const reply=await send({action:"poll",device:pc.id,...(digest!==reported?{installed}:{})});
      if(!current(token)||reply.error)return;
      if(reply.disabled){
        const next=loadSettings();
        if(next.storeDevice?.id===pc.id){delete next.storeDevice;saveSettings(next);}
        return;
      }
      reported=digest;
      if(!reply.jobId)return;
      const {ownedStoreActions,ownedStoreSlug}=await shared("storeModel");
      if(!current(token)||loadSettings().storeDevice?.id!==pc.id)return;
      const game=reply.game;
      let opened=false;
      if(game?.store&&typeof game.id==="string"&&!game.playniteId&&!installed.includes(ownedStoreSlug(game))){
        const url=ownedStoreActions({store:game.store,id:game.id,epicArtifact:game.epicArtifact})[0]?.[1];
        if(url)opened=await open(url,{skipUtm:true}).then(result=>result!==false,()=>false);
      }
      if(current(token))await send({action:"ack",jobId:reply.jobId,device:pc.id,opened});
    }finally{busy=false}
  }
  async function sync(){
    const token=loadSettings().launcherToken;
    if(!token||process.platform!=="win32"||Date.now()-lastSync<60*60_000)return;
    lastSync=Date.now();
    const result=await request("/api/library/owned?sync=1",{timeoutMs:12000});
    if(!current(token)||!result.sources?.length)return;
    const file=await galaxy(app,result.sources.some(s=>s.achievements));
    if(!file?.text||!current(token))return;
    const {parseLibraryFile}=await shared("owned");
    const body=parseLibraryFile(file.text,file.name);
    const selected=result.sources.find(s=>s.accountRef===body.accountRef);
    if(!selected||!current(token))return;
    const sync={id:selected.id,revision:selected.revision};
    const progress=selected.achievements?JSON.parse(file.text).progress:null;
    if(progress?.length)body.progress=progress;
    const saved=await request("/api/library/owned",{method:"POST",body:{...body,sync},timeoutMs:18000});
    if(saved.count&&current(token))onChanged();
  }
  return {enable,poll,sync,list};
}
async function matchInstalls(libraries,handoffs){
  const {ownedStoreActions,uniqueOwnedStoreGames}=await shared("storeModel");
  const urls=uniqueOwnedStoreGames(libraries).flatMap(game=>ownedStoreActions({...game,playniteId:undefined}).map(([,url])=>url));
  return handoffs.find(urls);
}
const parseLibrary=async(text,name)=>(await shared("owned")).parseLibraryFile(text,name);
module.exports={storeModel:()=>shared("storeModel"),parseLibrary,amazon,epicCatalog,controller,readLocal,gogAwards,legendary,epicCandidates,galaxy,matchInstalls};