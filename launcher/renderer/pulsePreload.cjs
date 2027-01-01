"use strict";
const {ipcRenderer}=require("electron");
ipcRenderer.on("pulse-frame",(_,data)=>{
  const main=document.querySelector("main");
  if(!main)return;
  main.style.background="rgba(7,20,33,"+(data.opacity || (data.contrast?100:80))/100+")";
  main.querySelector("strong").style.color=data.color==="white"?"#fff":data.color==="gold"?"#ffd675":"#6ce3fa";
  const graph=main.querySelector("canvas"),details=main.querySelector("div");
  const ms=data.graph.at(-1);
  main.querySelector("strong").textContent=data.fps===null?"Waiting…":data.fps+" FPS";
  main.querySelector("span").textContent=data.mode==="fps"?"":ms===null?"Pulse":ms+" ms";
  graph.hidden=data.mode==="fps";
  if(!graph.hidden){
    const ctx=graph.getContext("2d");
    ctx.clearRect(0,0,240,44);
    data.graph.forEach((v,i)=>{
      if(v===null)return;
      const h=Math.max(1,Math.min(44,v));
      ctx.fillStyle=v>33.4?"#ffbd65":"#5ce0f3";
      ctx.fillRect(240-(data.graph.length-i)*4,44-h,3,h);
    });
  }
  details.hidden=data.mode!=="details";
  if(!details.hidden)details.textContent="CPU "+(data.cpu==null?"…":data.cpu+"%")+"    ·    RAM "+(data.ram==null?"…":data.ram+"%");
});
