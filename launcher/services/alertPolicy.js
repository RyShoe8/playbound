"use strict";
const priority = new Set(["play_invite","party_invite","party_ready","party_launched","event_starting","ltp_party_ready","call_invite"]);
const levels = ["all","priority","off"];
function alertMode(value, fallback="all"){
  return levels.includes(value) ? value : fallback;
}
function allowAlert(item, saved, overrides, snoozed, now=Date.now()){
  if(snoozed || item?.readAt) return false;
  const expires = item?.expiresAt || item?.meta?.expiresAt;
  if(expires && Date.parse(expires)<=now)return false;
  const base=alertMode(saved);
  const mode=overrides.length
    ? Math.max(...overrides.map(v=>levels.indexOf(alertMode(v,base))))
    : levels.indexOf(base);
  return mode===0 || (mode===1 && priority.has(item?.type));
}
module.exports={alertMode,allowAlert};
