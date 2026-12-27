"use strict";

// A campaign must never silently fall through to a different mod. In particular
// the ET: Legacy installer is also used for the base "official" library entry.
function campaignJoin(connect,editions,playable) {
  const {host,port,gameSlug,editionSlug,ticket,mod,campaign}=connect||{};
  if(typeof host!=="string"||!/^[a-zA-Z0-9][-.a-zA-Z0-9]*$/.test(host)||!Number.isInteger(port)||port<1||port>65535)
    throw Error("Your campaign room is not ready yet.");
  const ra=gameSlug==="openra"&&mod==="ra"&&editionSlug==="official";
  const et=gameSlug==="wolfenstein-enemy-territory"&&editionSlug==="et-legacy"&&typeof ticket==="string"&&/^[a-f0-9]{32}$/.test(ticket);
  const coop=["factorio","mindustry"].includes(gameSlug)&&editionSlug==="official";
  const community=typeof campaign==="string"&&/^[a-z0-9-]{1,64}$/.test(campaign)&&editionSlug==="official"&&communityJoin(connect);
  if(!ra&&!et&&!coop&&!community)throw Error("This campaign requires a supported game and edition.");
  const choices=community?community.choices??["official",...Object.keys(editions||{})]:coop?["official"]:ra?["official","ra","red-alert"]:["et-legacy","official"];
  const found=choices.find(key=>{
    const entry=editions?.[key];
    if(!entry||entry.pending)return false;
    const exe=playable(entry);
    if(!exe)return false;
    return !et||key==="et-legacy"||/(?:^|[\\/])(?:etl(?:\.x86_64)?|etlegacy)(?:\.exe|\.app)?$/i.test(exe);
  });
  if(!found)throw Error(community?community.missing:coop?"Install the base game to join this campaign.":ra?"Install OpenRA with Red Alert to join this campaign.":"Install ET: Legacy to join this campaign.");
  if(community)return {gameSlug,join:{host,port,...community.join},edition:found,options:{},...(community.addons?{addons:community.addons}:{})};
  return {gameSlug,join:ra?{host,port,mod:"ra"}:{host,port},edition:found,options:et?{missionSeat:ticket}:{}};
}
/** Campaigns made by a game's community: what each game needs besides an address. */
function communityJoin({gameSlug,name,password,campaign,addons}){
  if(gameSlug==="battle-for-wesnoth"&&typeof name==="string"&&/^[A-Za-z0-9_-]{1,20}$/.test(name)&&
    Array.isArray(addons)&&addons.length<=8&&addons.every(id=>typeof id==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id)))
    return {join:{name},addons,missing:"Install Battle for Wesnoth to join this campaign."};
  if(gameSlug==="freedoom"&&typeof password==="string"&&/^[0-9a-f]{12}$/.test(password))
    return {join:{password,iwad:campaign==="freedoom-phase-1"?"freedoom1.wad":"freedoom2.wad"},choices:["zandronum"],
      missing:"Install Freedoom + Zandronum (Multiplayer) to join this campaign."};
  return gameSlug==="mindustry"?{join:{},choices:["official"],missing:"Install the base game to join this campaign."}:null;
}
module.exports={campaignJoin};
