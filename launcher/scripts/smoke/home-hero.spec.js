const {test,expect,_electron}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");

test("Jump right in holds its position for long, short and missing descriptions", async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-redesign-"));
  const release=process.env.PLAYBOUND_TEST_ARCHIVE==="1";
  const env={...process.env, PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_HERO:"1",PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_LARGE:"1",
    PLAYBOUND_SMOKE_ALL_STORES:"1",PLAYBOUND_PREVIEW:"",PLAYBOUND_REDESIGN:release?"":"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  const args=[path.join(__dirname,"entry.js")];
  if(process.platform==="linux"&&process.env.CI)args.push("--no-sandbox");
  let app;
  try{
    app=await _electron.launch({args,env});
    const page=await app.firstWindow();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await expect(page.locator(".pb-home-lead #home-feature")).toBeVisible();
    await expect(page.locator("#view-home").getByRole("button", { name: /^(Game deals|This week)$/i })).toHaveCount(0);
    await expect(page.locator("#view-home #home-free-grid")).toHaveCount(1);
    if(release) expect(page.url()).toContain("app.asar/renderer/");
    for(const width of [1366,900]){
      await page.setViewportSize({width,height:720});
      const recent=page.locator("#pb-recent button");
      await expect(recent.nth(2)).toBeVisible();
      const positions=[];
      for(const index of [0,1,2,0]){
        await recent.nth(index).hover();
        await expect(recent.nth(index)).toHaveAttribute("aria-pressed","true");
        await page.waitForTimeout(150);
        // A catalog refresh can repaint the feature between hover and measurement.
        // Resolve the current game and its actions together before reading layout.
        const hero = page.locator("#home-feature:has(.pb-shortcuts)");
        await expect(hero.locator(".pb-shortcuts")).toBeVisible();
        const measurement=await page.waitForFunction(()=>{
          const hero=document.querySelector("#home-feature");
          const bounds=node=>node.getBoundingClientRect();
          const rail=document.querySelector("#pb-recent");
          const actions=hero?.querySelector(".pb-shortcuts");
          if(!rail || !actions?.offsetWidth)return false;
          const buttons=[...actions.querySelectorAll("button")].filter(b=>b.offsetWidth>0);
          if(!buttons.length)return false;
          // Hovering a partially visible card can scroll #content. Compare layout within it.
          const scrollTop=document.getElementById("content").scrollTop;
          return [bounds(hero).height,bounds(rail).top+scrollTop,bounds(actions).top+scrollTop,
            buttons.every(b=>bounds(b).right<=bounds(hero).right && bounds(b).bottom<=bounds(hero).bottom)];
        });
        const position=await measurement.jsonValue();
        await measurement.dispose();
        expect(position[3]).toBe(true);
        positions.push(position);
      }
      for (const pos of positions) expect(pos).toEqual(positions[0]);
    }
    await page.locator("#site-account").click();
    await expect(page.locator("#view-settings .gp-summary")).toContainText("1h");
    await expect(page.locator(".gp-style")).toContainText("Professional Corner Inspector");
    const shelf=page.locator(".gp-medals");
    await expect(shelf.locator("summary")).toContainText("Xonotic");
    await expect(shelf.locator(".gp-medal")).toHaveCount(0);
    await shelf.locator("summary").click();
    await expect(shelf.locator(".gp-medal")).toContainText("Back on track");
    await expect(page.locator(".gp-external")).toContainText("Steam");
    await page.locator(".gp-import").click();
    const steam = page.locator(".gp-service").filter({ has: page.getByText("Steam", { exact: true }) });
    const profileLink = steam.getByRole("textbox", { name: /Public Steam profile link/ });
    // One-click imports come first. A link to a public profile is under Advanced imports.
    await expect(steam.getByRole("button", { name: "Import games from Steam" })).toBeEnabled();
    await steam.getByText("Advanced imports").click();
    await steam.getByText("Add a public Steam profile by link").click();
    await profileLink.fill("steamcommunity.com/id/fixture");
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.send("account",{connected:true,message:"Library synced"}));
    await page.waitForTimeout(200);
    await expect(profileLink).toHaveValue("steamcommunity.com/id/fixture");
    await steam.getByRole("button", { name: "Import Steam stats" }).click();
    await expect(steam).toContainText("1h 20m");
    await expect(page.locator(".gp-headline")).toContainText("1h");
    await expect(page.locator(".gp-steam")).toContainText("1h 20m");
    await expect(page.locator(".gp-steam")).not.toContainText("Only you");
    await expect(page.locator(".gp-game")).toContainText("Fixture");
    await steam.getByRole("button",{name:"Disconnect"}).click();
    await steam.getByRole("button",{name:"Remove connection"}).click();
    await expect(profileLink).toBeVisible();
    await expect(page.locator(".gp-steam")).toBeHidden();
    const audience=page.getByRole("group",{name:"Gaming stats visibility"});
    await expect(audience.getByRole("button",{name:"Public"})).toHaveAttribute("aria-pressed","true");
    for(const name of ["Friends only","Private","Public"]){
      const option=audience.getByRole("button",{name});
      await option.click();
      await expect(option).toHaveAttribute("aria-pressed","true");
    }
    await page.locator(".pb-hub-tabs [data-section=play]").click();
    await expect(page.locator(".gp-profile")).toBeHidden();
    await page.locator(".pb-hub-tabs [data-section=gaming]").click();
    await expect(page.locator(".gp-game")).toContainText("Xonotic");
    await page.setViewportSize({width:1366,height:850});
    await page.locator('#sidebar [data-view="events"]').first().click();
    await page.getByRole("button",{name:/^See all \d+ campaigns/}).click();
    const operation=page.locator('#campaign-desk [data-preview="dead-letter"]');
    await operation.click();
    const preview=page.locator(".pb-launcher-scenario");
    await expect(preview).toContainText("Protect Oasis");
    await preview.getByRole("button",{name:"Hawk"}).click();
    await preview.getByRole("button",{name:"5. Fuel Dump"}).click();
    await expect(preview).toContainText("Capture Fuel Dump");
    await expect(preview).toContainText("Mail call");
    await expect(preview.locator(".pb-mission-actions")).toHaveCount(0);
    await preview.getByRole("button",{name:"← Campaigns"}).click();
    await expect(operation).toBeVisible();
    await page.locator("#site-account").click();
    await expect(page.locator(".gp-game")).toBeVisible();
    await page.locator(".site-account-menu summary").click();
    await page.locator("#site-signout").click();
    await expect(page.locator(".gp-profile")).toHaveCount(0);
    await expect(page.locator("#site-account-name")).toHaveText("Sign in to PlayBound");
    expect(errors).toEqual([]);
  }finally{
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
});
