const {test, expect, _electron, chromium} = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

test("A signed-in phone sends game, edition and party selections to one PC and verifies the destination",async()=>{
  test.skip(process.env.PB_LOCAL_TRANSFER_TEST!=="1","Needs an isolated preview database");
  test.setTimeout(140000);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-transfer-"));
  const folder=path.resolve(__dirname,"../../dist/preview-checks");
  const origin="http://127.0.0.1:3216";
  const {email,password}=JSON.parse(fs.readFileSync(path.join(folder,"local-accounts.json")));
  expect(email[0].endsWith("@example.invalid")).toBe(true);
  const pcName = process.env.PB_LOCAL_DESK === "1" ? "Studio PC" : "Studio PC "+root.slice(-4);
  const env={...process.env,PB_TRANSFER_NAME:pcName,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_PREVIEW:"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  const browser=await chromium.launch();
  try {
    const context=await browser.newContext({baseURL:origin,viewport:{width:390,height:844},hasTouch:true,isMobile:true,
      userAgent:"Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36"});
    const http=context.request;
    const {csrfToken}=await (await http.get("/api/auth/csrf")).json();
    await http.post("/api/auth/callback/credentials",{form:{email:email[0],password,csrfToken,callbackUrl:origin,json:"true"},maxRedirects:0});
    env.PB_TRANSFER_OWNER = (await (await http.get("/api/auth/session")).json()).user?.id;
    expect(env.PB_TRANSFER_OWNER).toMatch(/^[a-f0-9]{24}$/);
    app=await _electron.launch({args:[path.join(__dirname,"entry.js")],env});
    const pc=await app.firstWindow();
    await expect(pc.locator("#site-account-name")).toHaveText("Smoke User",{timeout:20000});
    const mobile=await context.newPage();
    // The responsive game header remounts after device detection. Wait for
    // client activity before tapping instead of targeting the server markup.
    await mobile.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const ready=mobile.waitForRequest(req=>req.url().startsWith(origin+"/api/game-activity"),{timeout:60000});
    await mobile.goto("/games/openra",{waitUntil:"load",timeout:65000});
    await http.post("/api/launcher/transfer",{data:{action:"devices"}});
    const dialog=mobile.getByRole("dialog").filter({hasText:"OpenRA"});
    const start=mobile.getByRole("button",{name:"Install on device",exact:true});
    await ready;
    await start.tap({timeout:16000});
    await expect(dialog).toBeVisible();
    const choose=dialog.getByRole("button",{name:new RegExp(pcName)}).first();
    await expect(choose).toBeVisible({timeout:8000});
    await expect(dialog.getByRole("button",{name:new RegExp(pcName)})).toHaveCount(1);
    await mobile.screenshot({path:path.join(folder,"send390.png")});
    await choose.tap();
    await expect(dialog).toContainText("Waiting for the launcher");
    const beat=()=>pc.evaluate(()=>window.playbound.presenceHeartbeat({status:"online"}));
    await beat();
    const panel=pc.getByRole("region",{name:"Sent to this PC"});
    await expect(panel).toContainText("OpenRA",{timeout:8000});
    await expect(dialog).toContainText("Your PC received",{timeout:11000});
    await mobile.screenshot({path:path.join(folder,"received390.png")});
    await expect(panel).toBeInViewport({ratio:0.95});
    await expect(panel).toHaveCSS("position","fixed");
    await panel.getByRole("button",{name:"Install"}).click({trial:true,timeout:6000});
    await panel.screenshot({path:path.join(folder,"receipt.png")});
    await pc.screenshot({path:path.join(folder,"receiver.png")});
    await dialog.getByRole("button",{name:"Close",exact:true}).tap();
    await mobile.getByRole("button",{name:"View request",exact:true}).tap();
    await dialog.getByRole("button",{name:"Cancel request"}).tap();
    await expect(dialog).toContainText("Request cancelled.");
    await panel.getByRole("button",{name:"Install"}).click();
    await expect(panel).toHaveCount(0);
    await expect(pc.locator("#view-game-detail.active")).toHaveCount(0);
    await dialog.getByRole("button",{name:"Choose a device"}).tap();
    await choose.tap();
    await expect(dialog).toContainText("Waiting for the launcher");
    await beat();
    await panel.getByRole("button",{name:"Install"}).click();
    await expect(dialog).toContainText("Opened in PlayBound",{timeout:14000});
    await expect(pc.locator('.view.active[data-ready="openra"]')).toBeVisible();
    await mobile.screenshot({path:path.join(folder,"opened390.png")});
    await dialog.getByRole("button",{name:"Done"}).tap();
    const post=async(data,expected=200,client=http)=>{
      const res=await client.post("/api/launcher/transfer",{data,maxRedirects:0});
      const body=await res.json();
      expect(res.status(),body?.error).toBe(expected);
      return body;
    };
    const devices=(await post({action:"devices"})).devices.filter(row=>row.name===pcName);
    expect(devices).toHaveLength(1);
    const device=devices[0].device;
    const guest=await browser.newContext({baseURL:origin});
    await post({action:"devices"},401,guest.request);
    const csrf=await (await guest.request.get("/api/auth/csrf")).json();
    await guest.request.post("/api/auth/callback/credentials",{form:{email:email[1],password,csrfToken:csrf.csrfToken,callbackUrl:origin,json:"true"},maxRedirects:0});
    expect((await post({action:"devices"},200,guest.request)).devices).toEqual([]);
    const edition={gameSlug:"openra",editionSlug:"combined-arms"};
    await post({action:"send",device,target:edition},409,guest.request);
    await guest.close();
    const send=async target=>{
      const {id}=await post({action:"send",device,target},201);
      await beat();
      await expect(panel).toBeVisible({timeout:6000});
      return async ()=>(await post({action:"status",device,id})).phase;
    };
    const checkEdition=await send(edition);
    await expect(panel).toContainText(/Combined Arms/i);
    await panel.getByRole("button",{name:"View edition"}).click();
    await expect.poll(checkEdition).toBe("opened");
    await expect(pc.locator('.view.active[data-ready="openra:combined-arms"]')).toBeVisible();
    await pc.screenshot({path:path.join(folder,"transfer-edition.png")});
    const partyId="688000000000000000000001";
    const route="/api/parties/"+partyId;
    const room=async ()=>(await (await http.get(route)).json()).party;
    const initial=await room();
    expect(initial.gameSlug).toBe("openra");
    expect(initial.editionSlug||"official").toBe("official");
    const party={partyId,selection:initial.selection};
    const stale=await send(party);
    try {
      const changed=await http.patch(route,{data:{editionSlug:"combined-arms"}});
      expect(changed.ok()).toBeTruthy();
      await panel.getByRole("button",{name:"Open party"}).click();
      await expect.poll(stale).toBe("changed");
      await expect(pc.locator('.view.active[data-ready="openra:combined-arms"]')).toBeVisible();
    } finally {
      expect((await http.patch(route,{data:{editionSlug:null}})).ok()).toBeTruthy();
    }
    const checkParty=await send({partyId,selection:(await room()).selection});
    await panel.getByRole("button",{name:"Open party"}).click();
    await expect.poll(checkParty,{timeout:12000}).toBe("opened");
    await expect(panel).toHaveCount(0);
    await expect(pc.locator("#friends-party-area[data-party='"+partyId+"']")).toBeVisible();
    const picker=pc.locator('[data-for="party-openra-edition-select"]');
    await expect(picker.locator("select option")).toHaveCount(2);
    await expect(picker.locator("select")).toHaveValue("official");
    await expect(picker.locator(".premium-select-label")).toHaveText("OpenRA (Official)");
    await expect(pc.locator("#statusbar-msg")).not.toContainText(/expired|changed/i);
    await expect.poll(()=>pc.evaluate(()=>document.getElementById("friends-party-area").getBoundingClientRect().top >=
      document.querySelector(".launcher-topbar").getBoundingClientRect().bottom-1)).toBeTruthy();
    await pc.screenshot({path:path.join(folder,"transfer-party.png")});
  } catch(error) {
    if (app) {
      const pc=await app.firstWindow();
      console.log("Diagnostic",await pc.evaluate(async()=>{
        const {partyStore}=await import("./partyStore.js");
        const {state}=await import("./shared.js");
        const doc=document.getElementById("friends-party-area");
        const server=await window.playbound.getPartySync().catch(e=>({error:e.message}));
        const room=server.myParties?.[0];
        return {view:state.currentView,painted:!!doc?.dataset.party,active:!!partyStore.current,
          matches:!!room&&room.id===partyStore.current?.id&&room.selection===partyStore.current?.selection,
          member:room?.members?.some(user=>user.userId===state.accountState.userId),syncErrors:server.errors||server.error,
          count:server.myParties?.length};
      }).catch(e=>e.message));
    }
    console.log("Isolated profile",root);
    if(fs.existsSync(path.join(root,"receiver.log")))console.log(fs.readFileSync(path.join(root,"receiver.log"),"utf8").slice(-400));
    throw error;
  } finally {await browser.close();await app?.close();}
});
