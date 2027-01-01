"use strict";
const fs=require("node:fs/promises");
const path=require("node:path");
const {promisify}=require("node:util");
const execute=promisify(require("node:child_process").execFile);

function parseGpu(text){
  return text.trim().split(/\r?\n/).flatMap(line=>{
    const [name,load,temp,used,total]=line.split(",").map(s=>s.trim());
    if(!name||!total)return [];
    const fields=[];
    if(/^\d+$/.test(load))fields.push(load+"% GPU");
    if(/^\d+$/.test(temp))fields.push(temp+" °C");
    if(/^\d+$/.test(used)&&/^\d+$/.test(total))fields.push(used+" / "+total+" MiB VRAM");
    return fields.length?[name+" · "+fields.join(" · ")]:[];
  });
}
async function gpu(){
  const tool=process.platform==="win32"?path.join(process.env.SystemRoot||"C:\\Windows","System32","nvidia-smi.exe"):"/usr/bin/nvidia-smi";
  try{
    await fs.access(tool);
    const {stdout}=await execute(tool,["--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total","--format=csv,noheader,nounits"],{timeout:2300,windowsHide:true});
    return parseGpu(stdout);
  }catch{
    if(process.platform!=="linux")return [];
    const rows=[];
    for(const card of (await fs.readdir("/sys/class/drm").catch(()=>[])).filter(n=>/^card\d+$/.test(n))){
      const dir="/sys/class/drm/"+card+"/device/";
      const load=await fs.readFile(dir+"gpu_busy_percent","utf8").catch(()=>"");
      if(!/^\d+$/.test(load.trim()))continue;
      const sensor=(await fs.readdir(dir+"hwmon").catch(()=>[])).find(n=>/^hwmon\d+$/.test(n));
      const temp=sensor&&await fs.readFile(dir+"hwmon/"+sensor+"/temp1_input","utf8").catch(()=>null);
      rows.push(card+" · "+load.trim()+"% GPU"+(Number(temp)>0?" · "+Math.round(Number(temp)/1000)+" °C":""));
    }
    return rows;
  }
}
// Separate swap chains so an auxiliary UI surface cannot double the game's FPS.
function fps(csv,pid){
  const lines=csv.trim().split(/\r?\n/);
  const at=lines.findIndex(l=>l.includes("MsBetweenPresents"));
  if(at<0)return null;
  const fields=lines[at].split(",").map(x=>x.trim());
  const id=fields.indexOf("ProcessID"), interval=fields.indexOf("MsBetweenPresents"),chain=fields.indexOf("SwapChainAddress");
  if(id<0||interval<0||chain<0)return null;
  const counts=new Map();
  for(const row of lines.slice(at+1)){
    const parts=row.split(",");
    const ms=Number(parts[interval]);
    if(Number(parts[id])!==pid||!(ms>0&&ms<10000))continue;
    const stats=counts.get(parts[chain])||{count:0,time:0};
    stats.count++;stats.time+=ms;counts.set(parts[chain],stats);
  }
  const best=[...counts.values()].sort((a,b)=>b.count-a.count)[0];
  return best?.count>=5?Math.round(1000*best.count/best.time):null;
}
async function presentMon(){
  if(process.platform!=="win32")return null;
  const programFiles=process.env.ProgramFiles;
  if(!programFiles)return null;
  for(const rel of ["Intel/PresentMon/PresentMon.exe","PresentMon/PresentMon.exe"]){
    const tool=path.join(programFiles,rel);
    if(!await fs.stat(tool).then(s=>s.isFile(),()=>false))continue;
    return tool;
  }
  return null;
}
async function sampleFps(pid){
  if(!Number.isSafeInteger(pid)||pid<1)return null;
  const tool=await presentMon();
  if(!tool)return {problem:"Install PresentMon Console in Program Files to measure FPS."};
  const {captureName,captureProblem,stopTrace}=require("./sessionMetrics");
  const name=captureName();
  try{
    const {stdout}=await execute(tool,["--process_id",String(pid),"--output_stdout","--v1_metrics","--timed","3","--terminate_after_timed","--session_name",name],
      {windowsHide:true,timeout:8000,maxBuffer:4*1024*1024});
    return fps(stdout,pid);
  }catch(error){
    if(error.killed)stopTrace(tool,name);
    return {problem:captureProblem(error.stderr)};
  }
}
module.exports={parseGpu,gpu,fps,sampleFps,presentMon};
