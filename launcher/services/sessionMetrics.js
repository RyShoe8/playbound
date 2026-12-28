"use strict";

// Keep at most 32 swap chains per interval and one minute of display history.
// Present intervals measure application submissions, not display refresh.
function frameWindow(pid){
  let columns, chains=new Map(), frames=0, elapsed=0;
  const graph=[];
  function line(text){
    if(!text || text.length>8192)return;
    const fields=text.split(",").map(s=>s.trim());
    if(fields.includes("MsBetweenPresents")){
      columns=["ProcessID","SwapChainAddress","MsBetweenPresents"].map(x=>fields.indexOf(x));
      if(columns.includes(-1))columns=null;
      return;
    }
    if(!columns || Number(fields[columns[0]])!==pid)return;
    const chain=fields[columns[1]], ms=Number(fields[columns[2]]);
    if(!chain || !(ms>0 && ms<10000))return;
    if(!chains.has(chain) && chains.size>=32)return;
    const stats=chains.get(chain)||{count:0,ms:0};
    stats.count++; stats.ms+=ms;
    chains.set(chain,stats);
  }
  function tick(){
    let best;
    for(const value of chains.values())if(!best || value.count>best.count)best=value;
    chains.clear();
    const valid=best?.count>=5;
    if(valid){frames+=best.count;elapsed+=best.ms;}
    graph.push(valid?Math.round(best.ms*10/best.count)/10:null);
    if(graph.length>60)graph.shift();
    return {fps:valid?Math.round(best.count*1000/best.ms):null, graph:[...graph]};
  }
  return {line,tick,summary:()=>elapsed>=10000 && frames>=60 ?
    {fps:Math.round(frames*1000/elapsed),measuredMs:Math.round(elapsed)} : null};
}

function startCapture(program,pid,send,ended){
  const stream=frameWindow(pid);
  const child=require("node:child_process").spawn(program,["--process_id",String(pid),
    "--output_stdout","--v1_metrics","--terminate_on_proc_exit","--session_name",
    "PlayBound-"+process.pid+"-"+pid],{windowsHide:true,stdio:["ignore","pipe","ignore"]});
  const lines=require("node:readline").createInterface({input:child.stdout});
  lines.on("line",stream.line);
  let empty=0,closed=false;
  const timer=setInterval(()=>{
    const data=stream.tick();
    empty=data.fps==null?empty+1:0;
    if(empty>=30)return close();
    send(data);
  },1000);
  function close(){
    if(closed)return;
    closed=true;
    clearInterval(timer);
    lines.close();
    if(child.exitCode===null && !child.killed)child.kill();
    ended(stream.summary());
  }
  child.once("error",close);
  child.once("exit",close);
  return close;
}
module.exports={frameWindow,startCapture};
