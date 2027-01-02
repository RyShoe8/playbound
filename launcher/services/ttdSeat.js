"use strict";

const fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");
const {updateIniSetting}=require("./gamePlayerName");

// OpenTTD saves whatever name it was started with. Each campaign match gets its
// own settings folder, so the name the server knows this seat by never lands in
// the player's own settings. The game still finds its downloaded graphics.
/** platform/game-host/campaignTtd.js makes the same name from the ticket. */
const ttdName=ticket=>"pb-"+createHash("sha256").update("playbound-ttd-seat:"+ticket).digest("hex").slice(0,12);

/** Everywhere the game may keep its settings on each system, in the order it looks. */
function ttdFolders({platform=process.platform,home,documents,env=process.env}){
  if(platform==="win32")return [path.join(documents||path.join(home,"Documents"),"OpenTTD")];
  if(platform==="darwin")return [path.join(home,"Documents","OpenTTD")];
  return [path.join(home,".openttd"),path.join(env.XDG_CONFIG_HOME||path.join(home,".config"),"openttd")];
}

/** Prepares the folder and returns the arguments that point the game at it. */
function ttdSeatArgs({ticket,folder,...system}){
  if(!/^[a-f0-9]{32}$/.test(ticket||""))throw Error("Your campaign seat is not ready yet.");
  const own=ttdFolders(system).find(dir=>fs.existsSync(path.join(dir,"openttd.cfg")));
  fs.mkdirSync(folder,{recursive:true});
  // Bring the player's own controls and window along.
  for(const name of ["openttd.cfg","private.cfg","hotkeys.cfg","windows.cfg","favs.cfg"]){
    const from=own&&path.join(own,name),to=path.join(folder,name);
    if(from&&fs.existsSync(from))fs.copyFileSync(from,to);
    else fs.rmSync(to,{force:true});
  }
  // Newer versions keep the name in private.cfg and older settings had it in openttd.cfg.
  for(const name of ["openttd.cfg","private.cfg"]){
    const file=path.join(folder,name);
    fs.writeFileSync(file,updateIniSetting(fs.existsSync(file)?fs.readFileSync(file,"utf8"):"","network","client_name",ttdName(ticket)));
  }
  return ["-c",path.join(folder,"openttd.cfg")];
}

module.exports={ttdName,ttdFolders,ttdSeatArgs};
