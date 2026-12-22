// Layout and presence checks against the local disposable replica, no external accounts.
const {chromium}=require("@playwright/test");
const fs=require("node:fs");
const assert=require("node:assert/strict");
const origin="http://127.0.0.1:3216",folder="dist/preview-checks";
const routes=[["editions","/editions"],["mods","/mods"],["deals","/deals"],["together","/multiplayer"],["social","/friends"],["events","/events"],["inbox","/community"],["account","/profile"],["pass","/multi-pass"],["panel","/hosting"],["yourlibrary","/library"],["owned","/library?view=owned"],["submit","/submit-game"],["developer","/developers"],["support","/feedback"],["controller","/controller"],["guide","/guides"],["connect","/connect"],["favorite","/library?view=favorites"],["suggestmod","/submit-mod"],["suggestedition","/submit-edition"],["weekly","/weekly"],["bug","/report-bug"],["people","/looking-to-party"]];
const extended=process.argv.includes("--extended");
if(extended) routes.push(
 ["about","/about"],["alternatives","/alternatives"],["compare","/compare"],["editorial","/blog"],
 ["collections","/collections"],["studio","/developer"],["controls","/controls"],["openplatform","/open-platform"],
 ["standards","/standards"],["privacy","/privacy"],["serverbrowse","/servers"],["makeevent","/events/create"],
 ["find","/search?q=openra"],["edition","/games/openra/editions/combined-arms"],["gamebuilds","/games/openra?tab=editions"],
 ["gamemods","/games/openra?tab=mods"],["compat","/games/openra#system-requirements"],["achievements","/games/openra?tab=achievements"],["bindings","/games/openra?tab=controls"],
 ["gameservers","/games/openra/servers"],["launcher","/launcher"],["phonehelp","/guides/phone-as-controller"]
);
(async()=>{
 const browser=await chromium.launch();
 const reports=[];
 try{
   const context=await browser.newContext({baseURL:origin,reducedMotion:"reduce"});
   const {email,password}=JSON.parse(fs.readFileSync(folder+"/local-accounts.json"));
   assert(email[0].endsWith("@example.invalid"));
   const http=context.request;
   const {csrfToken}=await (await http.get("/api/auth/csrf")).json();
   await http.post("/api/auth/callback/credentials",{form:{email:email[0],password,csrfToken,callbackUrl:origin,json:"true"},maxRedirects:0});
   assert.ok((await (await http.get("/api/auth/session")).json()).user?.id);
   const focus=process.argv.includes("--catalog-only");
   for(const [key,url] of (process.argv.includes("--tabs-only")?[]:focus?routes.filter(([id])=>["edition","gamebuilds","gamemods","compat","achievements","bindings"].includes(id)):routes)){
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message.slice(0,125)));
    try{
      const res=await page.goto(url,{waitUntil:"domcontentloaded",timeout:35000});
      await page.waitForTimeout(550);
      assert.equal(new URL(page.url()).origin,origin);
      assert.equal(res.status(),200);
      // A streamed Next.js not-found response can have a 200 status. Check
      // what the player actually sees and follow the game's real navigation.
      assert.ok(!/Respawn point not found/i.test(await page.locator("body").innerText()), "Missing screen "+key);
      if(key==="compat") await page.locator("#system-requirements").scrollIntoViewIfNeeded();
      if(key==="achievements") await page.getByText("Semi Newb",{exact:true}).first().waitFor();
      if (key==="panel"){
        const first=page.locator(".pbp-editions").first();
        await first.locator("summary").click();
        await first.locator(".pbp-builds button").first().click();
        const review=page.getByRole("button",{name:/Review .+ plan/}).first();
        await review.click();
      }
      const widths=[];
      for (const width of [320,390,430,640,768,1187,1440]){
        await page.setViewportSize({width,height:width===1187?793:900});
        await page.waitForTimeout(160);
        if(key==="panel")await page.locator(".pbp-review").evaluate(n=>n.scrollIntoView({block:"center",behavior:"instant"}));
        if (key==="compat") await page.locator("#system-requirements").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        if (key==="achievements") {
          const label=page.locator('nav[data-surface] summary span').filter({hasText:/achievements/i});
          const fit=await label.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.offsetHeight<=parseFloat(getComputedStyle(el).lineHeight)*1.4);
          assert.ok(fit,"Achievements label at "+width);
          await page.getByText("Semi Newb",{exact:true}).first().evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        }
        const dimensions=await page.evaluate(()=>({extra:document.documentElement.scrollWidth-innerWidth,
          heading:document.querySelector("h1")?.innerText?.slice(0,45)||document.title.slice(0,44)}));
        widths.push({...dimensions,width});
        if ([390,1187].includes(width)) await page.screenshot({path:folder+"/"+key+width+".png",timeout:14000});
      }
      console.log(key,new URL(page.url()).pathname,widths[1].heading,"overflow",Math.max(...widths.map(s=>s.extra)),errors.length);
      reports.push({key,path:new URL(page.url()).pathname,widths,errors});
      if (widths.some(w=>w.extra>0)||errors.length)process.exitCode=1;
    } catch(err){console.log("Check failed",key,err.message.slice(0,104));reports.push({key,error:err.message.slice(0,104)});process.exitCode=1}
    finally{await page.close()}
   }
   if (reports.length) fs.writeFileSync(folder+(focus?"/game-tabs.json":"/screens.json"),JSON.stringify(reports,null,2));
   if(focus)return;

   // Closing a web tab must not disconnect a host's other devices or leave
   // guests with a broken invitation. Exercise a restored page and a real reload.
   const invite="/party/688000000000000000000001";
   assert.equal((await http.post("/api/presence/end",{data:{scope:"tab"}})).status(),400);
   const tab=await context.newPage();
   // Chromium can omit beacon Blob bytes from the network inspector.
   // Read a copy of the payload and let the native sendBeacon proceed.
   await tab.addInitScript(()=>{
     const send=navigator.sendBeacon.bind(navigator);
     navigator.sendBeacon=(url,body)=>{
       if(url==="/api/presence/end" && body instanceof Blob) window.tabEndBody=body.text();
       return send(url,body);
     };
   });
   const presence=action=>tab.waitForResponse(r=>r.url()===origin+"/api/presence/"+action && r.ok(),{timeout:15000});
   const [start]=await Promise.all([presence("start"),tab.goto("/games/openra",{waitUntil:"domcontentloaded"})]);
   const session=(await start.json()).sessionId;
   assert(session);
   await tab.waitForTimeout(250);
   await Promise.all([presence("end"),tab.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})))]);
   const closed=JSON.parse(await tab.evaluate(()=>window.tabEndBody));
   assert(closed.sessionId===session && closed.scope==="tab","Closure must target only this tab");
   const [restored]=await Promise.all([presence("start"),tab.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})))]);
   assert.notEqual((await restored.json()).sessionId,session);
   await tab.waitForTimeout(250);
   await Promise.all([presence("start"),tab.reload({waitUntil:"domcontentloaded"})]);
   await tab.waitForTimeout(350);
   await tab.close();
   const visitor=await browser.newContext({baseURL:origin,viewport:{width:320,height:850},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
   try{
     const phone=await visitor.newPage();
     await phone.goto(invite,{waitUntil:"domcontentloaded"});
     const field=phone.getByRole("textbox",{name:"Message the party",exact:true});
     await field.tap({timeout:10000});
     await field.fill("Test draft");
     for (const [width,height] of [[390,446],[320,345],[430,480]]) {
       await phone.setViewportSize({width,height});
       await phone.waitForFunction(()=>{
         const form=document.querySelector("[data-guest-room] form");
         return form && form.contains(document.activeElement) && [...form.querySelectorAll("input,button")].every(el=>{
           const r=el.getBoundingClientRect();
           return r.top>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
         });
       },undefined,{timeout:3000});
     }
     console.log("Guest message and Send remained visible at three reduced touch viewport heights.");
     await phone.setViewportSize({width:320,height:850});
     await phone.getByRole("button",{name:"Leave",exact:true}).tap();
     await phone.getByText(/You left the party/).waitFor({timeout:7000});
     console.log("Guest invitation still works after host page restore, reload and tab closure.");
   }finally{ await visitor.close(); }
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
