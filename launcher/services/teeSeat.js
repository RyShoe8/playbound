"use strict";

const fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");

// Teeworlds saves whatever name it was started with. Each campaign match gets
// its own settings folder, so the name the server knows this seat by never
// lands in the player's own settings.
/** platform/game-host/campaignTee.js makes the same name from the ticket. */
const teeName=ticket=>"pb-"+createHash("sha256").update("playbound-tee-seat:"+ticket).digest("hex").slice(0,12);

const FILE="settings07.cfg";

/** Everywhere the game may keep its settings on each system, in the order it looks. */
function ownSettings({platform=process.platform,home,appData,env=process.env}){
  if(platform==="win32")return [path.join(appData,"Teeworlds",FILE)];
  if(platform==="darwin")return [path.join(home,"Library","Application Support","Teeworlds",FILE)];
  return [path.join(home,".teeworlds",FILE),path.join(env.XDG_DATA_HOME||path.join(home,".local","share"),"teeworlds",FILE)];
}

/** Prepares the folder and returns the settings that point the game at it. */
function seatEnv({ticket,folder,...system}){
  if(!/^[a-f0-9]{32}$/.test(ticket||""))throw Error("Your campaign seat is not ready yet.");
  const {platform=process.platform}=system;
  // Linux may look for its display key in the home folder, so say where that is.
  const key=system.env?.XAUTHORITY||path.join(system.home||"",".Xauthority");
  const env=platform==="win32"?{APPDATA:folder}:platform==="darwin"?{HOME:folder}:{HOME:folder,XDG_DATA_HOME:path.join(folder,".local","share"),XAUTHORITY:key};
  const own=ownSettings(system).find(file=>fs.existsSync(file));
  const mine=ownSettings({platform,home:folder,appData:folder,env}).at(-1);
  fs.mkdirSync(path.dirname(mine),{recursive:true});
  // Bring the player's own controls, looks and picture along. The last name wins.
  fs.writeFileSync(mine,(own?fs.readFileSync(own,"utf8").trimEnd()+"\n":"cl_show_welcome 0\n")+'player_name "'+teeName(ticket)+'"\n');
  return env;
}

module.exports={teeName,ownSettings,seatEnv};
