"use strict";

const fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");

// Hypersomnia knows each player by a signing key. Each campaign match gets a
// key made from its seat ticket, in a folder of its own, so the player's real
// key never leaves the place the game keeps it.
/** platform/game-host/campaignHyper.js makes the same key from the ticket. */
const hyperSeed=ticket=>createHash("sha256").update("playbound-hypersomnia-seat:"+ticket).digest("hex");

/** Where the game keeps the player's settings. On a Mac it has no fixed place. */
function hyperFolder({platform=process.platform,home,documents,env=process.env}){
  if(platform==="win32")return path.join(documents||path.join(home,"Documents"),"My Games","Hypersomnia","user");
  if(platform==="linux")return path.join(env.XDG_CONFIG_HOME||path.join(home,".config"),"Hypersomnia","user");
  return null;
}

/** Prepares the folder and returns the arguments that point the game at it. */
function hyperSeatArgs({ticket,folder,playerName,...system}){
  if(!/^[a-f0-9]{32}$/.test(ticket||""))throw Error("Your campaign seat is not ready yet.");
  const own=hyperFolder(system),user=path.join(folder,"user"),conf=path.join(user,"conf.d"),keys=path.join(user,".keys");
  fs.rmSync(conf,{recursive:true,force:true});
  for(const dir of [conf,keys])fs.mkdirSync(dir,{recursive:true,mode:0o700});
  // Bring the player's own controls, window and name along.
  const from=path.join(own||"","runtime_prefs.json"),to=path.join(user,"runtime_prefs.json");
  if(own&&fs.existsSync(from))fs.copyFileSync(from,to);
  else fs.rmSync(to,{force:true});
  const mine=own&&path.join(own,"conf.d");
  if(mine&&fs.existsSync(mine))for(const file of fs.readdirSync(mine,{withFileTypes:true}))
    if(file.isFile()&&file.name.endsWith(".json")&&file.name!=="private.json")fs.copyFileSync(path.join(mine,file.name),path.join(conf,file.name));
  // The first file counts least, so a name the player chose in the game wins.
  if(playerName)fs.writeFileSync(path.join(conf,"00-playbound-name.json"),JSON.stringify({client:{nickname:playerName}}));
  fs.writeFileSync(path.join(keys,"account.key"),"hypersomnia-key-v1:"+hyperSeed(ticket)+"\n",{mode:0o600});
  const last=path.join(folder,"playbound.json");
  fs.writeFileSync(last,JSON.stringify({prompted_for_sign_in_once:true}));
  return ["--appdata-dir",folder,"--apply-config",last];
}

module.exports={hyperSeed,hyperFolder,hyperSeatArgs};
