"use strict";
const {setTimeout:delay}=require("node:timers/promises");

function limits(value={}){
  return {
    rate:[1,2,5,10,20,50].includes(value.rate)?value.rate:0,
    updates:["night","day"].includes(value.updates)?value.updates:"any",
  };
}
function updateAllowed(period,hour=new Date().getHours()){
  return period==="night"?hour<6:period==="day"?hour>=6&&hour<18:true;
}
// Charge bytes before handing them to the stream. Keep waits interruptible,
// discard unused credit and never leave a paused transfer behind on cancellation.
function transfers(read,now=Date.now,wait=delay){
  let prefs,paused=false,next=0;
  const get=()=>prefs??=limits(read());
  function configure(value){
    prefs=limits(value);next=0;
  }
  async function gate(bytes,signal){
    const rate=get().rate;
    if(rate)next=Math.max(now(),next)+1000*bytes/(rate*1024**2);
    while(paused||next>now()){
      signal?.throwIfAborted();
      await wait(paused?300:Math.min(250,Math.ceil(next-now())),undefined,{signal});
    }
  }
  return {gate,configure,paused:()=>paused,pause:value=>{paused=value===true;next=0;},
    canUpdate:()=>!paused&&updateAllowed(get().updates)};
}
module.exports={transfers,limits,updateAllowed};
