// Offline browser smoke for the real web component and Electron renderer.
// Usage: node check_views.cjs /absolute/path/to/verified/recap.mp4
const path=require("node:path"),fs=require("node:fs");
const {chromium}=require("../../../launcher/node_modules/playwright");
const {buildSync}=require("../../node_modules/esbuild");
const assert=require("node:assert/strict");
const dir=path.resolve(__dirname,"../..");
const clip=fs.readFileSync(process.argv[2]);
const web=buildSync({stdin:{resolveDir:dir,loader:"tsx",contents:
  'import {createRoot} from "react-dom/client";import {CampaignHighlights} from "./src/components/events/CampaignHighlights";'+
  'createRoot(document.querySelector("article")).render(<details><summary>Blitz</summary><CampaignHighlights id={"a".repeat(24)} index={0}/></details>)'},
  jsx:"automatic",platform:"browser",format:"iife",bundle:true,write:false,
  define:{"process.env.NODE_ENV":'"production"'}}).outputFiles[0].text;
const renderer=fs.readFileSync(path.resolve(dir,"../launcher/renderer/campaign.js"),"utf8");
const style=fs.readFileSync(path.join(dir,"public/library-owned/preview.css"),"utf8");
const html='<!doctype html><meta name="viewport" content="width=device-width"><main class="view active"><article></article></main>';
async function check(browser,device,width){
  const page=await browser.newPage({viewport:{width,height:820}});
  page.setDefaultTimeout(6000);
  page.on("pageerror",e=>console.error(e.message));
  const base="https://test.invalid";
  const calls=[];
  await page.route("**/*",async r=>{
    const req=r.request();
    if(req.url().startsWith(base+"/events/"))return r.fulfill({contentType:"text/html",body:html});
    if(req.url()===base+"/api/campaigns/highlights"){
      const {action}=req.postDataJSON();
      calls.push(action);
      return r.fulfill({json:action==="status"?{state:"ready",seconds:60,poster:base+"/poster"}:
        action==="watch"?{url:base+"/video"}:{}});
    }
    if(req.url()===base+"/video"){
      const from=Number(req.headers().range?.match(/^bytes=(\d+)/)?.[1]||0);
      return r.fulfill({status:206,headers:{"Content-Type":"video/mp4","Accept-Ranges":"bytes",
        "Content-Range":"bytes "+from+"-"+(clip.length-1)+"/"+clip.length},body:clip.subarray(from)});
    }
    return r.abort();
  });
  await page.goto(base+"/events/"+"a".repeat(24)+"#highlights-0");
  if(device==="launcher"){
    await page.addStyleTag({content:style});
    await page.addScriptTag({type:"module",content:renderer+
      'const id="a".repeat(24);sessionStorage.setItem("pb:highlight:"+id,"0");'+
      'window.playbound={campaigns:async({id,index,operation})=>(await fetch("/api/campaigns/highlights",{method:"POST",body:JSON.stringify({id,index,action:operation})})).json()};'+
      'showCampaign(document.querySelector("article"),{event:{id,gameSlug:"openra"},campaign:{name:"Northline",template:{key:"northline-duel",theme:"operations",log:"Reports"},next:2,teams:[{mine:true,team:"North",wins:2,members:["Player"]}],chapters:["Blitz","Sidestep"].map(name=>({complete:true,name,stats:[],winner:"North",recap:"Done"}))}});'});
  }else await page.addScriptTag({content:web});
  await page.getByRole("button",{name:/Watch highlights/}).first().click();
  await page.waitForFunction(()=>document.querySelector("video")?.currentTime>0);
  assert.equal(await page.locator("video").evaluate(v=>v.controls&&v.playsInline),true);
  await page.locator("video").evaluate(v=>{v.currentTime=12;});
  await page.waitForFunction(()=>document.querySelector("video")?.currentTime>=12);
  if(device==="launcher"){
    await page.locator("main").evaluate(el=>el.classList.remove("active"));
    await page.waitForFunction(()=>!document.querySelector("video"));
    await page.locator("main").evaluate(el=>el.classList.add("active"));
  }else{
    await page.locator("summary").click();
    await page.waitForFunction(()=>document.querySelector("video")?.paused);
    await page.locator("summary").click();
  }
  await page.getByRole("button",{name:"Remove video"}).first().click();
  await page.getByRole("button",{name:/^Remove( for everyone\?)?$/}).first().click();
  await page.waitForFunction(()=>!document.querySelector("video"));
  await page.waitForFunction(()=>!document.body.innerText.includes("Watch highlights"));
  assert.deepEqual(calls.filter(c=>c!=="status"),["watch","remove"]);
  console.log(device,width,"open, play, seek, pause on exit, revoke passed");
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({args:["--autoplay-policy=no-user-gesture-required"]});
  try{for(const [name,w] of [["phone",375],["web",1440],["launcher",990]])await check(browser,name,w);}
  finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
