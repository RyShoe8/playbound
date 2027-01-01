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

// Never forward raw console output (which can include local paths) to the renderer.
function captureProblem(stderr){
  return /access (?:is )?denied|performance log users/i.test(String(stderr).slice(0,4096))
    ? "Windows blocked FPS tracing. Ask your PC administrator about Performance Log Users access. CPU and memory are still available in Device."
    : "PresentMon couldn’t measure this game. Check that the game is running and PresentMon Console is available.";
}

// On Windows killing the console can leave its ETW session active. Each
// capture owns a unique name so teardown cannot affect a later retry.
function captureName(){
  return "PlayBound-"+require("node:crypto").randomUUID();
}
function stopTrace(program,name){
  require("node:child_process").execFile(program,["--session_name",name,"--terminate_existing_session"],
    {windowsHide:true,timeout:3000},()=>{});
}

function startCapture(program,pid,send,ended){
  const stream=frameWindow(pid),name=captureName();
  const child=require("node:child_process").spawn(program,["--process_id",String(pid),
    "--output_stdout","--v1_metrics","--terminate_on_proc_exit","--session_name",name],{windowsHide:true,stdio:["ignore","pipe","pipe"]});
  let diagnostic="";
  child.stderr?.on("data",chunk=>{
    if(diagnostic.length<4096)diagnostic+=String(chunk).slice(0,4096-diagnostic.length);
  });
  const lines=require("node:readline").createInterface({input:child.stdout});
  lines.on("line",stream.line);
  let empty=0,closed=false;
  const timer=setInterval(()=>{
    const data=stream.tick();
    empty=data.fps==null?empty+1:0;
    if(empty>=30)return close("No frames received for 30 seconds. Resume the game and try again.");
    send(data);
  },1000);
  function close(problem){
    if(closed)return;
    closed=true;
    clearInterval(timer);
    lines.close();
    if(child.exitCode===null && !child.killed){
      child.kill();
      if(child.pid)stopTrace(program,name);
    }
    ended(stream.summary(),problem);
  }
  child.once("error",()=>close(captureProblem(diagnostic)));
  // Wait for stderr to drain, even when the console exits immediately.
  child.once("close",code=>close(code===0?undefined:captureProblem(diagnostic)));
  return ()=>close();
}
module.exports={frameWindow,startCapture,captureProblem,captureName,stopTrace};
