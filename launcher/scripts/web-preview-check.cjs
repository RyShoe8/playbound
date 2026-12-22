const {chromium,expect} = require('@playwright/test');
const path=require('node:path');
const fs=require('node:fs');
const base="http://127.0.0.1:3216";
const folder="dist/preview-checks";
async function test(){
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage();
 page.setDefaultTimeout(30000);
 page.on("pageerror",e=>console.log("Error",e.message.slice(0,155)));
 const results=[];
 // Simulate a blocked provider in a fresh tab after the ordinary layout pass.
 async function retryTrailer(){
   const offline=await browser.newPage({viewport:{width:390,height:850}});
   let attempts=0;
   await offline.route("https://www.youtube.com/iframe_api",route=>{attempts++;return route.abort()});
   try{
     await offline.goto(base+"/games/deus-ex-goty-edition",{waitUntil:"domcontentloaded"});
     const retry=offline.getByRole("button",{name:"Retry trailer",exact:true});
     await expect(retry).toBeVisible({timeout:20000});
     const image=offline.locator('[aria-roledescription="carousel"] img').first();
     await expect.poll(()=>image.evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
     const before=attempts;
     await retry.click();
     await expect.poll(()=>attempts).toBeGreaterThan(before);
     await expect(retry).toBeVisible();
     const picker=offline.getByRole("combobox",{name:"Choose media"});
     const shot=await picker.locator("option").filter({hasText:"Screenshot"}).first().getAttribute("value");
     await picker.selectOption(shot);
     await expect(retry).toHaveCount(0);
     console.log("Trailer fallback, inline retry and screenshot navigation passed");
   }finally{await offline.close()}
 }
 const assert=require('node:assert/strict');
 for(const [name,url] of [["cup","/events/688000000000000000000003"],["campaign","/events/688000000000000000000002"],["guest","/party/688000000000000000000001"],["paid","/games/deus-ex-goty-edition"],["plans","/hosting"],["servers","/hosting/servers"],["free","/games/openra"],["catalog","/discover"],["home","/"]]){
   const res=await page.goto(base+url,{waitUntil:"domcontentloaded",timeout:160000});
   await page.waitForTimeout(1200);
   console.log(name,res.status(),(await page.locator("h1").allTextContents()).join(" ").slice(0,70));
   assert.equal(res.status(),200);
   if(name==="cup"){
     await expect(page.locator(".pb-competition")).toContainText("Tournament bracket");
     await expect(page.getByRole("button",{name:"Register",exact:true})).toHaveCount(0);
   }
   if(name==="campaign"){
      const progress=page.getByRole("region",{name:"Campaign progress"});
      await expect(progress).toContainText("The rail crossing");
      await expect(progress).toContainText("Northwatch");
      assert.equal(await progress.getByRole("button",{name:"Edit recap"}).count(),0);
      await progress.getByText("Battle report",{exact:true}).click();
      await expect(progress.getByText(/16 kills/)).toBeVisible();
      await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
   }
   if(name==="guest") {
      const form=page.getByPlaceholder("Message the party…");
      try{
        await form.waitFor({timeout:30000});await form.fill("Anyone up for a match?");
        await page.getByRole("button",{name:"Send",exact:true}).click();
        await expect(page.getByText("Anyone up for a match?",{exact:true})).toBeVisible();
        console.log("guest chat passed");
      }catch(e){console.log("guest failed",(await page.locator("section [role=alert]").allTextContents()).join(" ").slice(0,160));process.exitCode=1}
   }
   if(name==="paid"){
      const body=await page.locator("body").innerText();
      for(const value of ["Main story","23 h","28.5 h","39 h","333 player reports","525 player reports","149 player reports"])assert.ok(body.includes(value),value);
      assert.equal(body.includes("View editions"),false);
      console.log("duration",body.includes("Main story"),body.includes("28.5 h"),body.includes("39 h"),"editions",body.match(/View editions/g)?.length || 0);
   }
   if(name==="plans"){
     const catalogs=page.locator(".pbp-editions");
     await expect(catalogs).toHaveCount(3);
     for(let i=0;i<3;i++){
       const menu=catalogs.nth(i);
       await menu.locator("summary").click();
       await expect(menu.getByRole("searchbox")).toBeVisible();
       const count=await menu.locator(".pbp-builds button").count();
       console.log("Hosting options",i,count);
       assert.ok(count>0,"Catalog missing in the local demo");
       if(count) {
         await menu.getByRole("searchbox").fill("nonexistent-fixture");
         await expect(menu.locator(".pbp-builds button")).toHaveCount(0);
       }
       await menu.getByRole("searchbox").fill("");
       if(i===0){
         await menu.getByRole("combobox").selectOption("0");
         await expect(menu.locator(".pbp-builds button").first()).toContainText("Server sizes");
         await menu.locator(".pbp-builds button").first().click();
         await page.getByRole("button",{name:/Review .+ plan/}).first().click({timeout:5000});
         await expect(page.locator(".pbp-review")).toContainText("per month");
         await page.getByRole("button",{name:"Edit plan",exact:true}).click();
         await expect(page.locator(".pbp-review")).toHaveCount(0);
       } else await menu.locator("summary").click();
     }
   }
   for(const width of [320,390,430,768,1187,1440]){
     await page.setViewportSize({width,height:width===1187?793:900});
     await page.waitForTimeout(125);
     if(name==="paid" || name==="free"){
       const frame=page.locator(".new-game-hero .pb-reel-frame").first();
       const bounds=await frame.boundingBox();
       assert(bounds);
       const controls=await page.locator(".new-game-hero :is(.pb-reel-playback button,.pb-reel>button,.pb-reel-picker)").evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
       for(let i=0;i<controls.length;i++){
         const a=controls[i];
         assert(a.y>=bounds.y+bounds.height-1 && a.height>=43 && a.width>=43 && a.right<=bounds.x+bounds.width+1,"controls outside row "+width);
         assert(!controls.slice(i+1).some(b=>b.x<a.right && b.right>a.x && b.y<a.bottom && b.bottom>a.y),"overlapping controls "+width);
       }
     }
     if(name==="cup")await page.locator(".pb-competition").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
     if(name==="plans")await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
     const sizes=await page.evaluate(()=>({extra:document.documentElement.scrollWidth-innerWidth,tabs:[...document.querySelectorAll("nav[data-mobile-rail] a")].filter(a=>a.offsetHeight).length}));
     results.push({name,width,...sizes});
     if(sizes.extra>0 || (width<=768 && sizes.tabs!==5)){console.log(name,width,sizes);process.exitCode=1}
     if([390,1187].includes(width))await page.screenshot({path:path.join(folder,name+width+".png"),timeout:15000});
   }
 }
 fs.writeFileSync(path.join(folder,"widths.json"),JSON.stringify(results,null,2));
 console.log(results.length+" layout checks");
 await retryTrailer();
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})