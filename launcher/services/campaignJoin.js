"use strict";

const {createHash}=require("node:crypto");

// A campaign must never silently fall through to a different mod. In particular
// the ET: Legacy installer is also used for the base "official" library entry.
const duels={openarena:"OpenArena",xonotic:"Xonotic",unvanquished:"Unvanquished","warzone-2100":"Warzone 2100",luanti:"Luanti",supertuxkart:"SuperTuxKart","0ad":"0 A.D.","red-eclipse":"Red Eclipse",teeworlds:"Teeworlds",openttd:"OpenTTD",hypersomnia:"Hypersomnia",freeciv:"Freeciv",hedgewars:"Hedgewars"};

// The server matches this private ticket to a score. OpenArena and Unvanquished
// read it from the player's own info. Xonotic hears it as each game starts.
// Warzone 2100 turns it into the player's key in warzoneSeat.js. Luanti signs in
// with it, under a name that luantiSeat makes the same way on the game host.
// 0 A.D. plays under a name made from it, and SuperTuxKart does too, in kartSeat.js.
// Red Eclipse signs in with a key made from it, in eclipseSeat.js. Teeworlds
// plays under a name made from it, in teeSeat.js, and so does OpenTTD, in ttdSeat.js.
// Hypersomnia gets a signing key made from it, in hyperSeat.js. Hedgewars plays
// under a name made from it, in hogSeat.js.
function seatArgs(gameSlug,ticket){
  if(!/^[a-f0-9]{32}$/.test(ticket||""))return [];
  if(gameSlug==="luanti")
    return ["--name","pb-"+createHash("sha256").update("playbound-luanti-seat:"+ticket).digest("hex").slice(0,16),"--password",ticket];
  if(gameSlug==="0ad")
    return ["-autostart-playername=pb-"+createHash("sha256").update("playbound-0ad-seat:"+ticket).digest("hex").slice(0,16)];
  // Freeciv only takes letters and numbers in a name.
  if(gameSlug==="freeciv")
    return ["--name","pb"+createHash("sha256").update("playbound-freeciv-seat:"+ticket).digest("hex").slice(0,14)];
  if(gameSlug==="red-eclipse")return ["-x"+require("./eclipseSeat").seatScript(ticket)];
  if(["supertuxkart","teeworlds","openttd","hypersomnia","hedgewars"].includes(gameSlug))return [];
  return gameSlug==="xonotic"?["+alias","cl_hook_gamestart_all","say_team PB-"+ticket]:["+setu","pbseat",ticket];
}

function campaignJoin(connect,editions,playable) {
  const {host,port,gameSlug,editionSlug,ticket,mod}=connect||{};
  if(typeof host!=="string"||!/^[a-zA-Z0-9][-.a-zA-Z0-9]*$/.test(host)||!Number.isInteger(port)||port<1||port>65535)
    throw Error("Your campaign room is not ready yet.");
  if(connect?.route!==undefined){
    require("./campaignAssets").checkSeat(connect);
    if(gameSlug!=="mindustry"){
      const entry=editions?.[editionSlug];
      if(!entry||entry.pending||!playable(entry))throw Error(gameSlug==="freedoom"?
        "Install Freedoom with Zandronum to join.":
        gameSlug==="hurry-curry"?"Install Hurry Curry! to join.":"Install Wesnoth 1.18.x to join.");
      return {gameSlug,join:{host,port},edition:editionSlug,options:{campaignSeat:{route:connect.route,stage:connect.stage,ticket}}};
    }
  }
  const ra=gameSlug==="openra"&&mod==="ra"&&editionSlug==="official";
  const et=gameSlug==="wolfenstein-enemy-territory"&&editionSlug==="et-legacy"&&typeof ticket==="string"&&/^[a-f0-9]{32}$/.test(ticket);
  // OpenRA profiles seat these players, so there is no ticket to carry.
  const hv=gameSlug==="openhv"&&mod==="hv"&&editionSlug==="official";
  const coop=["factorio","mindustry"].includes(gameSlug)&&editionSlug==="official";
  const duel=Object.hasOwn(duels,gameSlug)&&editionSlug==="official"&&typeof ticket==="string"&&/^[a-f0-9]{32}$/.test(ticket);
  if(!ra&&!et&&!coop&&!duel&&!hv)throw Error("This campaign requires a supported game and edition.");
  const choices=coop||duel||hv?["official"]:ra?["official","ra","red-alert"]:["et-legacy","official"];
  const found=choices.find(key=>{
    const entry=editions?.[key];
    if(!entry||entry.pending)return false;
    const exe=playable(entry);
    if(!exe)return false;
    return !et||key==="et-legacy"||/(?:^|[\\/])(?:etl(?:\.x86_64)?|etlegacy)(?:\.exe|\.app)?$/i.test(exe);
  });
  if(!found)throw Error(duel||hv?"Install "+(duels[gameSlug]??"OpenHV")+" to join this campaign.":coop?"Install the base game to join this campaign.":ra?"Install OpenRA with Red Alert to join this campaign.":"Install ET: Legacy to join this campaign.");
  return {gameSlug,join:ra?{host,port,mod:"ra"}:{host,port},edition:found,options:et||duel?{missionSeat:ticket}:{}};
}
module.exports={campaignJoin,seatArgs};
