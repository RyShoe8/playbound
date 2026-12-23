"use strict";
const {setTimeout:delay}=require("node:timers/promises");
const PULSE_RATE = 2; // MiB/s, only for the active queue archive.

function limits(value={}){
  return {
    rate:[1,2,5,10,20,50].includes(value.rate)?value.rate:0,
    updates:["night","day","evening"].includes(value.updates)?value.updates:"any",
  };
}
function updateAllowed(period,hour=new Date().getHours()){
  if(period==="night")return hour>=2&&hour<8;
  if(period==="day")return hour>=8&&hour<18;
  if(period==="evening")return hour>=18||hour<2;
  return true;
}
// Charge bytes before handing them to the stream. Keep waits interruptible,
// discard unused credit and never leave a paused transfer behind on cancellation.
function transfers(read,now=Date.now,wait=delay){
  let prefs,paused=false,next=0;
  const get=()=>prefs??=limits(read());
  let playing=false,enabled=true,manualRate=false;
  const pulseActive=()=>playing && enabled;
  function setPlaying(value,pulse){
    playing=value;
    enabled=pulse!==false;
    if(!playing)manualRate=false;
  }
  function configure(value,rateSelected=false){
    const updated=limits(value);
    if(updated.rate!==get().rate)next=0;
    prefs=updated;
    enabled=value.pulse!==false;
    if(playing && rateSelected)manualRate=true;
  }
  async function gate(bytes,signal,eligible=false){
    signal?.throwIfAborted();
    const rate=get().rate;
    if(rate)next=Math.max(now(),next)+1000*bytes/(rate*1024**2);
    // Keep Pulse debt local to this chunk. It must never delay a concurrent
    // prerequisite, reset a user's cap or outlive the last game.
    const until=eligible && pulseActive() && !manualRate ? now()+1000*bytes/(PULSE_RATE*1024**2) : 0;
    while(true){
      const remaining=Math.max(next,pulseActive()&&!manualRate?until:0)-now();
      if(!paused && remaining<=0)return;
      signal?.throwIfAborted();
      await wait(paused?300:Math.min(250,Math.ceil(remaining)),undefined,{signal});
    }
  }
  return {gate,configure,setPlaying,pulseActive,paused:()=>paused,pause:value=>{paused=value===true;next=0;},
    canUpdate:()=>!paused&&updateAllowed(get().updates)};
}
module.exports={transfers,limits,updateAllowed};
