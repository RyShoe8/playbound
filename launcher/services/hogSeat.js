"use strict";

const fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");

// Hedgewars takes the player's nickname from its settings. Each campaign match
// gets a settings folder of its own, so the name the server knows this seat by
// never lands in the player's own settings.
/** platform/game-host/campaignHogs.js makes the same name from the ticket. */
const hogName=ticket=>"pb-"+createHash("sha256").update("playbound-hog-seat:"+ticket).digest("hex").slice(0,16);

/** Where the game keeps its settings on each system. */
function hogFolder({platform=process.platform,home,documents}){
  if(platform==="win32")return path.join(documents||path.join(home,"Documents"),"Hedgewars");
  if(platform==="darwin")return path.join(home,"Library","Application Support","Hedgewars");
  return path.join(home,".hedgewars");
}

/** The player's own settings with this seat's nickname and no saved password. */
function seatSettings(text,name){
  const kept=[];
  let net=false;
  for(const line of text.split(/\r?\n/)){
    if(line.startsWith("["))net=line.trim()==="[net]";
    else if(net&&/^(nick|passwordhash|passwordlength|savepassword)=/.test(line))continue;
    kept.push(line);
  }
  const at=kept.findIndex(line=>line.trim()==="[net]");
  if(at<0)kept.push("[net]","nick="+name,"");
  else kept.splice(at+1,0,"nick="+name);
  return kept.join("\n");
}

/** Prepares the folder and returns the argument that points the game at it. */
function hogSeatArgs({ticket,folder,playerName,...system}){
  if(!/^[a-f0-9]{32}$/.test(ticket||""))throw Error("Your campaign seat is not ready yet.");
  const own=hogFolder(system),teams=path.join(folder,"Teams"),from=path.join(own,"Teams"),settings=path.join(own,"settings.ini");
  fs.rmSync(teams,{recursive:true,force:true});
  fs.mkdirSync(teams,{recursive:true});
  // Bring the player's own teams, controls and window along.
  const mine=fs.existsSync(from)?fs.readdirSync(from).filter(file=>file.endsWith(".hwt")):[];
  for(const file of mine)fs.copyFileSync(path.join(from,file),path.join(teams,file));
  if(!mine.length){
    // The game would name a first team after the seat.
    const name=(playerName||"").replace(/[^a-zA-Z0-9 _-]/g,"").trim().slice(0,24)||"Hedgehogs";
    fs.writeFileSync(path.join(teams,name+".hwt"),"[Team]\nName="+name+"\n");
  }
  fs.writeFileSync(path.join(folder,"settings.ini"),seatSettings(fs.existsSync(settings)?fs.readFileSync(settings,"utf8"):"",hogName(ticket)));
  return ["--config-dir="+folder];
}

module.exports={hogName,hogFolder,seatSettings,hogSeatArgs};
