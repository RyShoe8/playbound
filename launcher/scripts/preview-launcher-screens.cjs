// Electron visuals use the same isolated services as the smoke suite.
const { _electron, expect }=require("@playwright/test");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
async function capture(service,fn){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"playbound-visuals-"));
  let app;
  try{
    const env={...process.env,PLAYBOUND_PREVIEW:"1",...service,PLAYBOUND_SMOKE_ROOT:root};
    if(process.argv.includes("--packaged")){
      env.PLAYBOUND_TEST_ARCHIVE="1";
      delete env.PLAYBOUND_PREVIEW;
      delete env.PLAYBOUND_REDESIGN;
    }
    delete env.ELECTRON_RUN_AS_NODE;
    app=await _electron.launch({args:[path.resolve(__dirname,"smoke/entry.js")],env});
    const page=await app.firstWindow();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message.slice(0,117)));
    page.setDefaultTimeout(7000);
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User",{timeout:20000});
    await fn(page,app);
    if(errors.length)throw Error(errors.join(" / "));
  } finally{
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
}
async function snap(page,key){
 await page.waitForTimeout(440);
 await page.screenshot({path:"dist/preview-checks/desktop-"+key+".png"});
 console.log(key,await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
}
(async()=>{
 if(process.argv.includes("--revision")){
   return capture({PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_REVISION:"1",PLAYBOUND_HOSTING_PROMO:"1"},async(page)=>{
     const nav=id=>page.locator('#sidebar [data-view="'+id+'"]').first().click();
     await expect(page.locator('#nav-editions')).toBeVisible();
     await expect(page.locator("#home-feature .pb-shortcuts")).toBeVisible();
     await page.waitForTimeout(1100);
     await page.setViewportSize({width:2560,height:1080});
     await snap(page,"home-wide");
     await expect.poll(()=>page.locator("#home-feature img").evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
     const checkHome=()=>page.evaluate(()=>{
       const rail=document.querySelector("#pb-recent").getBoundingClientRect();
       const content=document.querySelector("#content");
       return {gap:Math.round(content.clientWidth+content.getBoundingClientRect().left-rail.right),
         overflow:content.scrollWidth-content.clientWidth,
         sizes:[...document.querySelectorAll("#home-feature .pb-shortcuts button")].map(el=>[el.offsetWidth,el.offsetHeight])};
     });
     for(const width of [2560,3440]){
       await page.setViewportSize({width,height:1080});
       await expect.poll(async()=>(await checkHome()).sizes.length,{timeout:10000}).toBeGreaterThan(1);
       const check=await checkHome();
       expect(check.gap).toBeLessThanOrEqual(21);
       expect(check.overflow).toBeLessThanOrEqual(1);
       expect(check.sizes.length).toBeGreaterThan(1);
       for (const size of check.sizes)expect(size).toEqual([144,44]);
       if(width===3440) await snap(page,"home-ultra");
       console.log("Home",width,check);
     }
     console.log("edges",await page.evaluate(()=>[innerWidth,...["#content",".view.active",".site-home-layout",".pb-home-lead","#pb-recent",".site-page-heading"].map(s=>{const el=document.querySelector(s);return [s,Math.round(el?.getBoundingClientRect().right||0),el && getComputedStyle(el).maxWidth]})]));
     await page.setViewportSize({width:1440,height:932});
     await snap(page,"home-new");
     await nav("games");
     await page.locator("#games-grid .game-card").first().press("Enter");
     await expect(page.locator(".site-media-stage")).toBeVisible();
     await snap(page,"game-new");
     await page.setViewportSize({width:1024,height:800});
     await snap(page,"game-small");
     await page.setViewportSize({width:1440,height:932});
     await nav("events");
     await snap(page,"events-new");
     await page.evaluate(()=>Object.defineProperty(navigator,"getGamepads",{value:()=>[{id:"T.Flight HOTAS 4",index:0,connected:true,axes:[0,0,0,0],buttons:Array.from({length:12},()=>({value:0}))}]}));
     await nav("couch");
     await page.getByText("Rename this computer").click();
     await page.locator("#set-remote-device-name").fill("Gaming PC");
     await page.getByRole("button",{name:"Save name"}).click();
     await expect(page.locator("#pb-stream-info")).toContainText("Gaming PC");
     await snap(page,"devices-new");
     const pads=page.locator("#pb-pads");
     await pads.getByRole("button",{name:"Link",exact:true}).click();
     await pads.getByRole("button",{name:"Test",exact:true}).click();
     await expect(pads.locator("output")).toBeVisible();
     await pads.getByRole("button",{name:"Stop test"}).click();
     await page.getByRole("button",{name:/Make default/}).click();
     await page.locator("#pb-pc-host").click();
     await expect(page.locator("#pb-pc-host")).toHaveAttribute("aria-checked","false");
     await page.getByText("Rename this computer").click();
     await page.locator("#set-remote-device-name").fill("Office desktop");
     await page.getByRole("button",{name:"Save name"}).click();
     await expect(page.locator("#pb-name-state")).toContainText("Name saved");
     await page.locator("#site-account").click();
     await snap(page,"settings-new");
     await page.locator("#view-settings [data-control-center]").click();
     await page.keyboard.press("Escape");
     await nav("couch");
     await expect(page.locator("#pb-stream-info")).toContainText("Office desktop");
     await expect(page.locator("#pb-pc-host")).toHaveAttribute("aria-checked","false");
     await expect(page.getByRole("button",{name:/Clear default/})).toBeVisible();
     await pads.getByRole("button",{name:"Unlink"}).click();
     await page.locator("#site-my-servers").click();
     await snap(page,"servers-new");
     await expect(page.getByText(/Stop all servers in the Windows test service/)).toHaveCount(0);
   });
 }
 if(process.argv.includes("--couch-code")){
   return capture({PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_COUCH_CODE:"1"},async page=>{
     await page.locator('#sidebar [data-view="friends"]').first().click();
     const panel=page.locator(".party-couch");
     await expect(panel).toContainText("DEMO42");
     await expect(panel.locator("#btn-party-couch-open")).toHaveAttribute("data-url","https://example.invalid/c/DEMO42");
     await panel.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
     await snap(page,"couch-code");
   });
 }
 if(process.argv.includes("--message")){
   return capture({PLAYBOUND_SMOKE_SHELF:"1"},async(page,app)=>{
     const opening=app.waitForEvent("window",{predicate:p=>p!==page,timeout:12000});
     await page.locator("#friend-size-toggle").click();
     const small=await opening;
     await small.locator('[data-tab="friends"]').click();
     await small.locator('[data-pick="friend-1"]').first().click();
     await small.locator(".pt-sheet [data-message]").fill("Ready for a game of Xonotic?");
     const send=small.locator('.pt-sheet [data-action="send-message"]');
     await expect(send).toBeEnabled();
     await send.scrollIntoViewIfNeeded();
     await snap(small,"message");
   });
 }
 if(process.argv.includes("--backups")){
   return capture({PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_BACKUPS:"1"},async page=>{
     await page.locator("#sidebar [data-view=library]").first().click();
     await page.locator(".pb-add-menu summary").click();
     await page.locator('.pb-add-menu [data-add="scan"]').click();
     await expect(page.locator("#library-scan-block")).toBeVisible();
     await snap(page,"find-copy");
     await page.locator("#library-add-close").click();
     await page.locator("#library-list .pb-face").filter({hasText:/openttd/i}).click();
     await page.locator("#library-list .pb-current .btn-lib-cloud-saves").first().click();
     const panel=page.locator(".library-saves-panel");
     await expect(panel.getByText("Saves differ between devices")).toBeVisible();
     await expect(panel.locator(".btn-saves-restore")).toHaveCount(2);
     await panel.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
     await page.waitForTimeout(850);
     await expect(panel.getByRole("button",{name:"Use the cloud copy"})).toBeInViewport();
     await snap(page,"save-conflict");
     console.log("Save choices",await panel.count(),await panel.boundingBox());
     await expect(panel.getByRole("button",{name:"Use the cloud copy"})).toBeInViewport();
   });
 }
 if (process.argv.includes("--machine")) {
   return capture({PLAYBOUND_HOSTING_PROMO:"1",PLAYBOUND_SMOKE_HOSTING:"owner",PLAYBOUND_SMOKE_MACHINES:"1"}, async page=>{
     await page.locator("#site-my-servers").click();
     const license=page.locator(".pb-machines").filter({hasText:"Stripe sandbox"});
     await expect(license).toContainText("$35 USD due today");
     await license.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
     await snap(page,"subscription");
     await page.locator(".pb-machines").getByText("Check status",{exact:true}).click();
     const machine=page.locator(".pb-machines article");
     await expect(machine).toContainText("oa_dm3 · 3 players");
     await machine.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
     await snap(page,"forge");
   });
 }
 if(process.argv.includes("--workflows")){
   await capture({PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_LIBRARY_PARTY:"1"},async page=>{
     await page.keyboard.press("F9");
     const panel=page.locator("dialog.xp");
     await expect(panel.getByRole("group",{name:"Visible sections"})).toBeVisible();
     await snap(page,"center");
     await panel.getByRole("button",{name:"Pause",exact:true}).click();
     await snap(page,"pause");
     await panel.getByRole("button",{name:"Resume",exact:true}).click();
     await panel.getByRole("button",{name:"Settings",exact:true}).click();
     await page.locator("#sidebar [data-view=library]").first().click();
     await page.locator("#library-list .pb-face").filter({hasText:"Xonotic"}).click();
     await page.locator("#library-list .pb-current .btn-lib-party").first().click();
     const lobby=page.locator("#friends-party-area");
     await expect(lobby).toContainText("Community slots available: 0");
     await snap(page,"created");
     await page.locator("#party-genre-select").selectOption("Action",{force:true});
     await page.locator("#party-game-input").click();
     await page.locator("#party-game-list").waitFor({state:"visible"});
     await snap(page,"change");
   });
   await capture({PLAYBOUND_SMOKE_HOSTING:"owner"},async page=>{
     await page.locator("#site-my-servers").click();
     const button=page.getByRole("button",{name:"Manage server",exact:true});
     await expect(button).toBeVisible();
     await snap(page,"account");
     await button.click();
     const host=page.locator("#view-my-servers");
     await expect(host.getByRole("heading",{name:"Fixture Clubhouse"})).toBeVisible();
     for(const name of ["Maps","Players","Backups","Activity"]){
       await host.locator(".workspace-manager-tabs").getByRole("button",{name,exact:true}).click();
       await expect(host.locator("[data-content]")).not.toContainText("Loading…");
       await snap(page,"manager-"+name);
     }
   });
   return;
 }
 await capture({PLAYBOUND_SMOKE_PASS:"1",PLAYBOUND_REDESIGN:"1",PLAYBOUND_PREVIEW:""},async page=>{
   await expect(page.locator(".preview-switches")).toHaveCount(0);
   await expect(page.locator('#sidebar-discovery input[value="PAID"]')).toHaveCount(1);
   await expect(page.locator('#friend-size-toggle [data-nav-icon="friendView"]')).toBeVisible();
   await page.locator(".site-account-menu summary").click();
   await expect(page.locator('.site-account-menu [data-nav-icon="multiPass"]')).toBeVisible();
   expect(await page.evaluate(()=>{
     const menu=document.querySelector(".site-account-menu>div");
     const pass=menu.querySelector('[data-nav-icon="multiPass"]').parentElement;
     return menu.getBoundingClientRect().bottom<=document.querySelector(".site-account").getBoundingClientRect().top &&
       pass.clientWidth>=pass.scrollWidth;
   })).toBe(true);
   await snap(page,"navigation");
 });
 await capture({PLAYBOUND_SMOKE_PARTY_VERSIONS:"servers"},async page=>{
    await page.locator('#sidebar [data-view="friends"]').first().click();
    const panel=page.locator(".party-panel").filter({hasText:"Sidewinder"}).first();
    await expect(panel.getByRole("button",{name:/Ready up/i})).toHaveCount(1);
    await expect(panel.locator(".party-public-server-row")).toHaveCount(30);
    await panel.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
    await page.evaluate(()=>{document.getElementById("content").scrollTop=Math.max(0,document.getElementById("content").scrollTop-130)});
    await snap(page,"room");
    await panel.locator(".party-public-server-list").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    await snap(page,"browsing");
    await page.locator('#sidebar [data-view="games"]').first().click();
    await expect(page.locator(".view.active #games-grid .game-card").first()).toBeVisible();
    await snap(page,"elsewhere");
 });
 await capture({PLAYBOUND_HOSTING_PROMO:"1"},async page=>{
   await page.locator("#site-my-servers").click();
   await expect(page.locator(".pb-planner .pbp-editions")).toHaveCount(3);
   await page.locator(".pbp-editions").first().evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
   await snap(page,"plans");
 });
 await capture({PLAYBOUND_SMOKE_EDITIONS:"1"},async (page,app)=>{
    await page.locator('#sidebar [data-view="games"]').first().click();
    await page.locator("#games-grid .game-card").first().press("Enter");
    await expect(page.locator(".site-media-stage")).toBeVisible();
    await snap(page,"detail");
    await page.locator("#topbar-back-btn").click();
    for(const id of ["events","multiplayer","settings"]){
      if (id==="settings") await page.locator("#site-account").click();
      else await page.locator('#sidebar [data-view="'+id+'"]').first().click();
      await page.waitForTimeout(450);
      await snap(page,id);
    }
    const opening=app.waitForEvent('window',{predicate:p=>p!==page,timeout:12000});
    await page.locator("#friend-size-toggle").click();
    const small=await opening;
    await expect(small.locator('[data-tab="friends"]')).toBeVisible();
    await expect(small.locator('#tabs [data-nav-icon]')).toHaveCount(4);
    expect(await small.locator('#tabs button').evaluateAll(buttons=>buttons.every(b=>b.scrollWidth<=b.clientWidth&&b.scrollHeight<=b.clientHeight))).toBe(true);
    await snap(small,"friendview");
    await small.locator('[data-tab="game"]').click();
    await snap(small,"smallgames");
 });
})().catch(err=>{console.error(err);process.exitCode=1});
