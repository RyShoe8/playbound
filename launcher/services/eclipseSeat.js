"use strict";

const {createHash}=require("node:crypto");

// Red Eclipse signs a player in with a private key. Each campaign seat has its
// own, made from its ticket, and only the campaign room knows the account.
/** platform/game-host/campaignEclipse.js makes the same account from the ticket. */
const eclipseSeat=ticket=>({
  name:"pb-"+createHash("sha256").update("playbound-eclipse-name:"+ticket).digest("hex").slice(0,16),
  key:createHash("sha256").update("playbound-eclipse-seat:"+ticket).digest("hex").slice(0,46),
});

/**
 * Signs in for this match. Once the player is in, their own account and
 * settings come back, so the game never saves the seat over them.
 */
function seatScript(ticket){
  const {name,key}=eclipseSeat(ticket);
  return ["pbnoauth = $noauthconfig","pbauth = $authconnect","noauthconfig 1","authconnect 1","authkey "+name+" "+key,
    "pbseat = [ if (getready) [ authkey; exec auth.cfg; noauthconfig $pbnoauth; authconnect $pbauth ] [ sleep 200 [ pbseat ] ] ]",
    "pbseat"].join("; ");
}

module.exports={eclipseSeat,seatScript};
