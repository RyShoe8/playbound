// Local QA only. Measures the launcher UI, never an installed game or a player's profile.
"use strict";
const { _electron } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function sample(app) {
  const metrics = () => app.evaluate(({app}) => {
    const rows = app.getAppMetrics();
    return { count:rows.length, cpu:rows.reduce((n,r) => n+r.cpu.percentCPUUsage,0),
      memory:Math.round(rows.reduce((n,r) => n+(r.memory.privateBytes ?? r.memory.workingSetSize),0)/1024) };
  });
  await wait(1500);
  await metrics();
  const readings=[];
  for (let i=0;i<5;i++) {
    await wait(1000);
    readings.push(await metrics());
  }
  const median=key=>readings.map(r=>r[key]).sort((a,b)=>a-b)[2];
  return {cpuPercent:Number(median("cpu").toFixed(2)),privateMiB:median("memory"),processes:median("count")};
}

async function run(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-qa-cost-"));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_PICTURES:"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.PLAYBOUND_SMOKE_SITE;
  let app;
  try {
    app=await _electron.launch({args:[path.join(__dirname,"smoke/entry.js")],env});
    const page=await app.firstWindow();
    await page.locator("#site-account-name").getByText("Smoke User").waitFor();
    await page.waitForLoadState("domcontentloaded");
    const initial=await sample(app);
    // Time one cold and five repeated launch screens with a local SVG. Two
    // animation callbacks allow a paint between the visible text and sample.
    const results=[];
    for (let i=0;i<6;i++){
      await page.evaluate(()=>{
        window.paintCheck=new Promise(resolve=>{
          const observer=new MutationObserver(()=>{
            const panel=document.querySelector(".xp-curtain");
            if (!panel) return;
            observer.disconnect();
            const img=panel.querySelector("img");
            const decoded=img.decode().then(()=>performance.timeOrigin+performance.now());
            requestAnimationFrame(()=>requestAnimationFrame(async()=>{
              const time=performance.timeOrigin+performance.now();
              const rect=panel.querySelector("h1").getBoundingClientRect();
              resolve({time,art:await decoded,visible:rect.height>0&&rect.y>=0&&rect.bottom<=innerHeight});
            }));
          });
          observer.observe(document.body,{childList:true});
        });
      });
      const start=await app.evaluate(({BrowserWindow})=>{
        const now=Date.now();
        BrowserWindow.getAllWindows()[0].webContents.send("play-experience",{
          slug:"demo",phase:"preparing",title:"Offline test",edition:"Blue",artChoices:["https://playbound.test/avatars/alien.svg"]
        });
        return now;
      });
      const ready=await page.evaluate(()=>window.paintCheck);
      assert.ok(ready.visible);
      results.push({paint:Math.round(ready.time-start),decode:Math.round(ready.art-start)});
      await page.getByText("Hide launch screen",{exact:true}).click();
    }
    const median=key=>results.slice(1).map(r=>r[key]).sort((a,b)=>a-b)[2];
    const visible=await sample(app);
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].hide());
    const hidden=await sample(app);
    console.log(JSON.stringify({initial,visible,hidden,coldMs:results[0],repeatMedianMs:{paint:median("paint"),decode:median("decode")}}));
  } finally {
    if(app)await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
}
const timeout=setTimeout(()=>{console.error("Launch check timed out");process.exit(1);},75000);
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>clearTimeout(timeout));
