// Local, offline integration benchmark using the real Video Studio editor and exporter.
// Supply a checkout with prepared FilmCraft and FFmpeg assets. No account, tokens or uploads.
const fs=require("node:fs"), path=require("node:path"),http=require("node:http");
const {chromium}=require("../../../launcher/node_modules/playwright");
const studio=path.resolve(process.argv[2]), project=path.resolve(process.argv[3]);
const publicDir=path.join(studio,"public");
const moduleRoot=path.join(studio,"src/lib/video");
const esbuild=require(path.join(studio,"node_modules/esbuild"));
const bundle=esbuild.buildSync({stdin:{resolveDir:moduleRoot,contents:`
import {editorUrl,importEditorFile} from "./client";
import {assembleStory} from "./assemble";
import {renderVideoPreview} from "./render";
window.cut=async function(){
  const frame=document.createElement("iframe");frame.width=1280;frame.height=720;frame.src=editorUrl("filmcraft");
  document.body.append(frame);let api;
  for(let i=0;i<300;i++){
    api=frame.contentWindow.filmcraft;
    if(api){try{await api.commands();break;}catch{api=null;}}
    await new Promise(r=>setTimeout(r,200));
  }
  if(!api)throw Error("Editor unavailable");
  const realm=frame.contentWindow;
  Object.assign(api,{FileClass:realm.File,output:realm.nucleasVideoOutput});
  await api.execute("file.newProject",{name:"OpenRA private test"});
  const edit=await (await fetch("/edit.json")).json(), id="000000000000000000000001";
  const bytes=await (await fetch("/action.mp4")).blob();
  await importEditorFile(api,"filmcraft",new File([bytes],id+".mp4",{type:"video/mp4"}));
  const cuts=edit.clips.map(c=>({mediaId:id,start:c.start,duration:c.end-c.start}));
  const doc=await assembleStory(api,{colour:"#45dafa",hook:edit.labels[0][2],closing:edit.labels.at(-1)[2],cuts},
      [{id,width:edit.width,height:edit.height}],{aspect:"landscape"});
  await fetch("/project.fcproj",{method:"POST",body:doc});
  const result=await renderVideoPreview(api,realm.nucleasVideoOutput,"filmcraft",m=>console.log(m),new AbortController().signal);
  await fetch("/studio.mp4",{method:"POST",body:result});
  return {size:result.size};
}`},platform:"browser",format:"iife",bundle:true,write:false}).outputFiles[0].contents;
const server=http.createServer((req,res)=>{
  const target=new URL(req.url,"http://localhost").pathname.slice(1);
  res.setHeader("Cross-Origin-Opener-Policy","same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy","require-corp");
  if(!target){res.setHeader("Content-Type","text/html");return res.end("<body><script src='/job.js'></script></body>");}
  if(target==="job.js"){res.setHeader("Content-Type","text/javascript");return res.end(bundle);}
  if(req.method==="POST"&&["project.fcproj","studio.mp4"].includes(target)){
    const stream=fs.createWriteStream(path.join(project,target),{flags:"wx"});
    stream.on("error",()=>res.writeHead(409).end()).on("finish",()=>res.end());
    return req.pipe(stream);
  }
  const file=path.resolve(publicDir,target);
  const source=["action.mp4","edit.json"].includes(target)?path.join(project,target):
    file.startsWith(publicDir+path.sep)&&/^(video-studio|ffmpeg)\//.test(target)?file:null;
  if(!source||!fs.existsSync(source)||!fs.statSync(source).isFile())return res.writeHead(404).end();
  res.setHeader("Content-Type",({".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".wasm":"application/wasm",".css":"text/css",".json":"application/json",".mp4":"video/mp4"})[path.extname(source)]||"application/octet-stream");
  fs.createReadStream(source).pipe(res);
});
server.listen(0,"127.0.0.1",async()=>{
  const begin=Date.now();let browser;
  try{
    const base="http://127.0.0.1:"+server.address().port;
    browser=await chromium.launch({headless:true,args:["--disable-gpu"]});
    const page=await browser.newPage();
    page.on("console",m=>console.log(m.text().slice(0,140)));
    await page.route("**/*",r=>r.request().url().startsWith(base+"/")?r.continue():r.abort());
    await page.goto(base);
    const result=await page.evaluate(()=>window.cut());
    console.log({...result,elapsed:(Date.now()-begin)/1000});
  }catch(e){console.error(e.message);process.exitCode=1;}
  finally{if(browser)await browser.close();server.close();}
});
