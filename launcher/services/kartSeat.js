"use strict";

const fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");

// SuperTuxKart takes a player's name from its settings folder and has no option
// for it. Each campaign match gets its own folder, so the name the server knows
// this seat by never lands in the player's own profile.
/** platform/game-host/campaignRace.js makes the same name from the ticket. */
const kartName=ticket=>"pb-"+createHash("sha256").update("playbound-kart-seat:"+ticket).digest("hex").slice(0,16);

/** Where the game keeps its settings on each system. */
function ownSettings({platform=process.platform,home,appData,env=process.env}){
  const base=platform==="win32"?path.join(appData,"supertuxkart"):
    platform==="darwin"?path.join(home,"Library","Application Support","supertuxkart"):
      path.join(env.XDG_CONFIG_HOME||path.join(home,".config"),"supertuxkart");
  return path.join(base,"config-0.10");
}

/** Prepares the folder and returns the setting that points the game at it. */
function seatEnv({ticket,folder,...system}){
  if(!/^[a-f0-9]{32}$/.test(ticket||""))throw Error("Your campaign seat is not ready yet.");
  const settings=path.join(folder,"config-0.10"),own=ownSettings(system),name=kartName(ticket);
  fs.mkdirSync(settings,{recursive:true});
  // Bring the player's own picture, sound and controls along.
  for(const file of ["config.xml","input.xml"])
    if(fs.existsSync(path.join(own,file)))fs.copyFileSync(path.join(own,file),path.join(settings,file));
  // No online account, so nobody's sign-in is copied or used.
  fs.writeFileSync(path.join(settings,"players.xml"),`<?xml version="1.0"?>
<players version="1">
  <current player="${name}"/>
  <player name="${name}" guest="false" use-frequency="1" icon-filename="" unique-id="1" saved-session="false" saved-user="0" saved-token="" last-online-name="" last-was-online="false" remember-password="false" default-kart-color="0"/>
</players>
`);
  return {SUPERTUXKART_SAVEDIR:folder};
}

module.exports={kartName,ownSettings,seatEnv};
