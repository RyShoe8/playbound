"use strict";

// A campaign must never silently fall through to a different mod. In particular
// the ET: Legacy installer is also used for the base "official" library entry.
function campaignJoin(connect,editions,playable) {
  const {host,port,gameSlug,editionSlug,ticket,mod}=connect||{};
  if(typeof host!=="string"||!/^[a-zA-Z0-9][-.a-zA-Z0-9]*$/.test(host)||!Number.isInteger(port)||port<1||port>65535)
    throw Error("Your campaign room is not ready yet.");
  if(connect?.route!==undefined){
    require("./campaignAssets").checkSeat(connect);
    if(gameSlug!=="mindustry"){
      const entry=editions?.[editionSlug];
      if(!entry||entry.pending||!playable(entry))throw Error(gameSlug==="freedoom"?
        "Install Freedoom with Zandronum to join.":"Install Wesnoth 1.18.5 and select it with Locate to join.");
      return {gameSlug,join:{host,port},edition:editionSlug,options:{campaignSeat:{route:connect.route,stage:connect.stage,ticket}}};
    }
  }
  const ra=gameSlug==="openra"&&mod==="ra"&&editionSlug==="official";
  const et=gameSlug==="wolfenstein-enemy-territory"&&editionSlug==="et-legacy"&&typeof ticket==="string"&&/^[a-f0-9]{32}$/.test(ticket);
  const coop=["factorio","mindustry"].includes(gameSlug)&&editionSlug==="official";
  if(!ra&&!et&&!coop)throw Error("This campaign requires a supported game and edition.");
  const choices=coop?["official"]:ra?["official","ra","red-alert"]:["et-legacy","official"];
  const found=choices.find(key=>{
    const entry=editions?.[key];
    if(!entry||entry.pending)return false;
    const exe=playable(entry);
    if(!exe)return false;
    return !et||key==="et-legacy"||/(?:^|[\\/])(?:etl(?:\.x86_64)?|etlegacy)(?:\.exe|\.app)?$/i.test(exe);
  });
  if(!found)throw Error(coop?"Install the base game to join this campaign.":ra?"Install OpenRA with Red Alert to join this campaign.":"Install ET: Legacy to join this campaign.");
  return {gameSlug,join:ra?{host,port,mod:"ra"}:{host,port},edition:found,options:et?{missionSeat:ticket}:{}};
}
module.exports={campaignJoin};
