"use strict";
const priority = new Set(["play_invite","party_invite","party_ready","party_launched","event_starting","ltp_party_ready","call_invite"]);
const levels = ["all","priority","off"];
function alertMode(value, fallback="all"){
  return levels.includes(value) ? value : fallback;
}
function trayInvitation(item) {
  const meta=item?.meta;
  return !!((item?.type==="play_invite" && meta?.inviteId) ||
    (meta?.partyId && (["party_invite","ltp_match_found","ltp_party_ready"].includes(item.type) || meta.actions?.includes("join"))));
}
function allowAlert(item, saved, overrides, snoozed, now=Date.now()){
  if(snoozed || item?.readAt) return false;
  if((item?.type==="play_invite" || item?.type==="party_invite") && item.meta?.inviteStatus && item.meta.inviteStatus!=="pending")return false;
  const expires = item?.expiresAt || item?.meta?.expiresAt;
  if(expires && Date.parse(expires)<=now)return false;
  const base=alertMode(saved);
  const mode=overrides.length
    ? Math.max(...overrides.map(v=>levels.indexOf(alertMode(v,base))))
    : levels.indexOf(base);
  return mode===0 || (mode===1 && priority.has(item?.type));
}
// Windows can keep a toast visible after the account or call changes.
// Track only active OS popups. Previously muted inbox items are never replayed.
function desktopPopups(){
  const active=new Map();
  function dismiss(id){
    const popup=active.get(id);
    if(!popup)return;
    active.delete(id);
    clearTimeout(popup.timer);
    try{popup.notification.close();}catch{ /* The OS may already have dismissed it. */ }
  }
  function show(item,notification,open){
    const id=item.id || Symbol();
    if(active.has(id))return;
    if(active.size>=32)dismiss(active.keys().next().value);
    const popup={notification};
    active.set(id,popup);
    function forget(){
      if(active.get(id)!==popup)return;
      active.delete(id);
      clearTimeout(popup.timer);
    }
    notification.once("close",forget);
    notification.once("failed",forget);
    notification.once("click",()=>{
      if(active.get(id)!==popup)return;
      forget();
      open();
    });
    const end=Date.parse(item.expiresAt || item.meta?.expiresAt);
    const lifetime=Number.isFinite(end)?Math.min(60000,Math.max(0,end-Date.now())):60000;
    popup.timer=setTimeout(()=>dismiss(id),lifetime);
    popup.timer.unref?.();
    try{notification.show();}catch(error){forget();throw error;}
  }
  function clear(){for(const id of active.keys())dismiss(id);}
  return {show,dismiss,clear};
}
module.exports={alertMode,allowAlert,trayInvitation,desktopPopups};
