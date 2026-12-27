"use strict";

// Warzone 2100 signs every player with an Ed25519 key kept in a player profile.
// For a campaign match the key comes from the private seat ticket, so the
// server recognizes this player before letting anyone in. It lives in its own
// folder: the player's own profile, statistics and saves are never opened.
const crypto=require("node:crypto");
const fs=require("node:fs");
const path=require("node:path");

/** campaignDuels.js on the game host derives the same public key. */
function seatKey(ticket){
  if(!/^[a-f0-9]{32}$/.test(ticket||""))throw Error("Invalid campaign seat. Rejoin from PlayBound.");
  const seed=crypto.createHash("sha256").update("playbound-warzone-seat:"+ticket).digest();
  const key=crypto.createPrivateKey({key:Buffer.concat([Buffer.from("302e020100300506032b657004220420","hex"),seed]),format:"der",type:"pkcs8"});
  const open=crypto.createPublicKey(key).export({format:"der",type:"spki"}).subarray(-32);
  return {open:open.toString("base64"),secret:Buffer.concat([seed,open]).toString("base64")};
}
/** Where the player's own settings are. Release builds use one folder for every version. */
function homeFolders({home,appData,platform=process.platform}){
  if(platform==="win32")return [path.join(appData,"Warzone 2100 Project","Warzone 2100")];
  if(platform==="darwin")return [path.join(home,"Library","Application Support","Warzone 2100 Project","Warzone 2100"),
    path.join(home,"Library","Application Support","Warzone 2100")];
  return [path.join(home,".local","share","warzone2100")];
}
const modified=file=>{try{return fs.statSync(file).mtimeMs;}catch{return 0;}};

/** Graphics, sound and key choices follow the player in. Whichever copy they changed last wins. */
function bringSettings(from,to){
  for(const name of ["config","keymap.json"]){
    const source=from.map(dir=>path.join(dir,name)).find(file=>modified(file));
    if(source&&modified(source)>modified(path.join(to,name)))fs.copyFileSync(source,path.join(to,name));
  }
}
function named(config,name){
  const lines=config.split(/\r?\n/).filter(line=>!/^\s*playerName\s*=/i.test(line));
  const section=lines.findIndex(line=>/^\s*\[general\]\s*$/i.test(line));
  if(section<0)lines.unshift("[General]");
  lines.splice((section<0?0:section)+1,0,"playerName="+name);
  return lines.join("\n");
}
function seatLaunch({join,ticket,name,folder,...folders}){
  const {host,port}=join||{};
  if(typeof host!=="string"||!/^[a-zA-Z0-9][-.a-zA-Z0-9]*$/.test(host)||!Number.isInteger(port)||port<1||port>65535)
    throw Error("Invalid campaign address.");
  const {secret}=seatKey(ticket);
  // The name is also a file name here.
  const player=String(name||"").replace(/[^a-zA-Z0-9 _-]/g,"").trim().slice(0,24).trim()||"Player";
  const profiles=path.join(folder,"multiplay","players");
  fs.mkdirSync(profiles,{recursive:true});
  bringSettings(homeFolders(folders),folder);
  const config=path.join(folder,"config");
  fs.writeFileSync(config,named(modified(config)?fs.readFileSync(config,"utf8"):"",player));
  fs.writeFileSync(path.join(profiles,player+".sta2"),"WZ.STA.v3\n0 0 0 0 0\n"+secret+"\n",{mode:0o600});
  return ["--configdir="+folder,"--join="+host+":"+port];
}
module.exports={seatKey,seatLaunch};
