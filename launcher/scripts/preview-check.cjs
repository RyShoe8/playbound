// No activation, real account, network requests or launching installed games.
const { _electron, expect }=require('@playwright/test');
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const packaged=process.argv.includes("--packaged");
const single=process.argv.includes("--large");
const soak=process.argv.includes("--soak");
async function measure(size,preview) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"preview-navigation-"));
 const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_LARGE:"1",PLAYBOUND_SMOKE_SIZE:String(size),PLAYBOUND_TEST_ARCHIVE:packaged?"1":"",PLAYBOUND_PREVIEW:preview&&!packaged?"1":""};
 delete env.ELECTRON_RUN_AS_NODE;
 const t=Date.now();
 const app=await _electron.launch({args:[path.resolve(__dirname,"smoke/entry.js")],env});
 try {
   const page=await app.firstWindow();
   page.on("pageerror",e=>console.log("renderer",e.message));
   await expect(page.locator("#site-account-name")).toHaveText("Smoke User",{timeout:20000});
   const cold=Date.now()-t;
   const isPreview=await page.evaluate(()=>window.playbound.preview);
   if((preview&&!packaged)!==isPreview)throw Error("Incorrect app identity");
   if(packaged) await expect(page.locator("html[data-pb]")).toHaveCount(1);
   if(preview) {
     await expect(page.locator('#sidebar-discovery input[value="PAID"]')).toHaveCount(1);
     await expect(page.locator('#nav-multiplayer')).toContainText("Play Together");
     await page.screenshot({path:"dist/preview-checks/home.png"});
   }
   await page.evaluate(()=>{
    window.bench=async (view,selector)=>{
      const t=performance.now();
      document.querySelector('#sidebar [data-view="'+view+'"]').click();
      while(!document.querySelector('.view.active '+selector)) {
        if(performance.now()-t>12000)throw Error("Missing "+view);
        await new Promise(requestAnimationFrame);
      }
      await new Promise(requestAnimationFrame);
      return Math.round(performance.now()-t);
    };
   });
   // Track rebuilding separately from the time to first usable row.
   const mainBefore=await app.evaluate(()=>({cpu:process.cpuUsage(),rss:process.memoryUsage().rss}));
   await page.evaluate(()=>{
     window.paintStats={shelf:0,cards:0,longTasks:0,worstTask:0};
     if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
        const observer=new PerformanceObserver(entries=>{
          for (const item of entries.getEntries()){
            window.paintStats.longTasks++;
            window.paintStats.worstTask=Math.max(window.paintStats.worstTask,Math.round(item.duration));
          }
        });
        observer.observe({type:"longtask"});
     }
     new MutationObserver(entries=>{
       for(const e of entries) {
         if(e.target.id==="games-grid")window.paintStats.cards+=e.addedNodes.length;
         if(e.target.id==="library-list")window.paintStats.shelf+=e.addedNodes.length;
       }
     }).observe(document.getElementById("content"),{childList:true,subtree:true});
   });
   const times=[];
   const memory=[];
   const protocol=soak ? await page.context().newCDPSession(page) : null;
   const iterations=soak?201:21;
   for(let i=0;i<iterations;i++){
    const games=await page.evaluate(()=>window.bench("games","#games-grid .game-card"));
    if(i===0) {
      await expect(page.locator("#games-grid .game-card")).toHaveCount(size,{timeout:10000});
      if(preview && !soak) await page.screenshot({path:"dist/preview-checks/games.png"});
    }
    const library=await page.evaluate(()=>window.bench("library","#library-list .pb-cell"));
    if(preview && !soak && i===0)await page.screenshot({path:"dist/preview-checks/library.png"});
    times.push([games,library]);
    if(protocol && (i===10 || (i>0 && i%50===0))){
      await protocol.send("HeapProfiler.collectGarbage");
      const counters=await protocol.send("Memory.getDOMCounters");
      const heap=await protocol.send("Runtime.getHeapUsage");
      memory.push({cycles:i,...counters,usedMiB:Math.round(heap.usedSize/104857.6)/10});
    }
   }
   const navigation=await page.evaluate(()=>window.paintStats);
   const mainAfter=await app.evaluate(()=>({cpu:process.cpuUsage(),rss:process.memoryUsage().rss}));
   const mainCpuMs=Math.round((mainAfter.cpu.user+mainAfter.cpu.system-mainBefore.cpu.user-mainBefore.cpu.system)/1000);
   const mainMemoryChangeMiB=Math.round((mainAfter.rss-mainBefore.rss)/1048576);
   const input=page.locator("#global-search-input");
   await input.fill("Catalog game");
   await input.press("Enter");
   await expect(page.locator("#search-games-grid .game-card").first()).toBeVisible();
   await page.waitForTimeout(350);
   const typing=await page.evaluate(async()=>{
    const field=document.querySelector('#global-search-input');
    const values=[];
    for(let i=0;i<20;i++){
      const t=performance.now();field.value=i%2?"Catalog game 2":"Catalog game";
      field.dispatchEvent(new Event('input',{bubbles:true}));
      await new Promise(requestAnimationFrame);values.push(Math.round(performance.now()-t));
    }
    return values.sort((a,b)=>a-b)[18];
   });
   const searchStart=Date.now();
   await input.fill("Catalog game 237");
   await expect(page.locator("#search-games-grid .game-card")).toHaveCount(1);
   const lastQueryMs=Date.now()-searchStart;
   await page.waitForTimeout(290);
   await expect(page.locator("#search-games-grid .game-card")).toContainText(["Catalog game 237"]);
   await input.fill("no-fixture-game-found");
   await expect(page.locator("#search-games-grid .game-card")).toHaveCount(0);
   console.log(JSON.stringify({size,preview,packaged,cold,navigation,mainCpuMs,mainMemoryChangeMiB,memory,first:times[0],lastQueryMs,p95:['games','library'].map((v,i)=>times.slice(1).map(a=>a[i]).sort((a,b)=>a-b)[Math.ceil((times.length-1)*.95)-1]),typing}));
 }finally{await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5})}
}
(async()=>{if(soak||single)return measure(1000,true);for(const size of [255,1000])for(const preview of packaged?[true]:[true,false])await measure(size,preview)})().catch(e=>{console.error(e);process.exitCode=1});
