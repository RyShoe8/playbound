const {test,expect,_electron}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");

test("redesigned launcher keeps filters compact, all owned sources visible, and friend invitations explicit",async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-redesign-"));
  const release=process.env.PLAYBOUND_TEST_ARCHIVE==="1";
  const env={...process.env, PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_LARGE:"1",
    PLAYBOUND_SMOKE_ALL_STORES:"1",PLAYBOUND_PREVIEW:"",PLAYBOUND_REDESIGN:release?"":"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  const args=[path.join(__dirname,"entry.js")];
  if(process.platform==="linux"&&process.env.CI)args.push("--no-sandbox");
  let app;
  try{
    app=await _electron.launch({args,env});
    const page=await app.firstWindow();
    const nav=async name=>page.locator('#sidebar [data-view="'+name+'"]').first().click();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await expect(page.locator(".pb-home-lead #home-feature")).toBeVisible();
    if(release) expect(page.url()).toContain("app.asar/renderer/");
    for(const width of [1366,900]){
      await page.setViewportSize({width,height:720});
      await nav("games");
      for (const section of ["games","editions","deals"]){
        if(section!=="games")await nav(section);
        const view=page.locator('#view-'+section);
        await expect(view.locator(".view-title")).toBeVisible();
        if(section==="deals"){
          await expect(view.locator("#deals-genre-chips .premium-select-btn")).toBeVisible();
          expect((await view.locator(".pb-deal-filters").boundingBox()).height).toBeLessThan(195);
        } else {
          const menu = view.locator(".catalog-menu");
          await expect(menu).toBeHidden();
          expect((await view.locator("#games-grid").boundingBox()).y).toBeLessThan(340);
          await view.locator("[data-filter=genres]").click();
          await expect(menu).toBeVisible();
          expect(await menu.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
          if(section==="games"){
            await menu.locator('[data-value=Strategy]').click();
            await expect(view.locator(".catalog-total")).toHaveText("243");
            await menu.locator('[data-value=Action]').click();
            await expect(menu.locator('[aria-pressed=true]')).toHaveCount(2);
            await menu.locator("[data-clear]").click();
            await expect(view.locator(".catalog-total")).toHaveText("255");
          }
          await page.keyboard.press("Escape");
          await expect(menu).toBeHidden();
        }
        expect(await page.locator("#content").evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
      }
    }
    await nav("library");
    const cells=page.locator("#library-list .pb-cell");
    await expect(cells).toHaveCount(100);
    await page.locator('#sidebar [data-library-section="owned"]').click();
    await expect(page.locator("#library-count")).toHaveText("3 of 4 games · 1 installed here · 3 not installed");
    await expect(cells).toHaveCount(3);
    await page.locator("#pb-ownership [data-import]").click();
    const accounts=page.locator("#library-owned");
    await accounts.getByRole("button",{name:"Sync libraries on this device"}).click();
    await accounts.getByText("Review Epic games").click();
    const checkbox=accounts.getByRole("checkbox",{name:"Unverified title"});
    await expect(checkbox).not.toBeChecked();
    await expect(accounts.getByText("Save selected")).toBeDisabled();
    await checkbox.check();
    await expect(accounts.getByText("Save selected (1)")).toBeEnabled();
    await accounts.getByRole("button",{name:"Close"}).click();
    await expect(page.locator("#library-list")).not.toContainText("Unverified title");
    await page.locator("#pb-group").selectOption("",{force:true});
    await expect(page.locator("#library-count")).toHaveText("4 games · 1 installed here · 3 not installed");
    await expect(cells).toHaveCount(4);
    await page.locator("#library-source").selectOption("custom-steam-",{force:true});
    await expect(cells).toHaveCount(2);
    await expect(page.locator("#library-list [data-game=openra]")).toHaveCount(1);
    await page.locator("#library-source").selectOption("custom-epic-",{force:true});
    await expect(cells).toHaveCount(2);
    await expect(page.locator("#library-list")).toContainText("Deus Ex");
    await page.locator("#library-source").selectOption("",{force:true});
    await page.locator("#pb-group").selectOption("uninstalled",{force:true});
    await expect(cells).toHaveCount(3);
    await page.locator("#pb-group").selectOption("otherPC",{force:true});
    await expect(cells).toHaveCount(1);
    await expect(cells.first()).toContainText("Remote Example");
    await page.locator('#sidebar [data-library-section="installed"]').click();
    await expect(cells).toHaveCount(100);
    await expect(page.locator("#library-count")).toContainText("2 editions");
    await nav("multiplayer");
    await expect(page.locator("#mp-start-party-sec-btn")).toHaveCount(0);
    await page.locator("#view-multiplayer .pb-tablist").getByText("Scheduled").click();
    await expect(page.getByRole("heading",{name:"Scheduled parties",exact:true})).toBeVisible();
    await expect(page.locator("#view-multiplayer")).toBeVisible();
    await expect(page.locator("#mp-schedule .pb-schedule-row")).toContainText("Saturday Party");
    await expect(page.locator("#mp-schedule")).not.toContainText("Fixture Cup");
    await expect(page.locator('#sidebar [data-view="friends"]')).toHaveCount(0);
    await require("./openFriends")(page);
    await expect(page.locator('#sidebar [data-view="multiplayer"]')).toHaveClass(/active/);
    await page.getByLabel("Select Taylor",{exact:true}).check();
    await page.getByLabel("Select Lou",{exact:true}).check();
    await page.locator("[data-common]").click();
    await expect(page.locator(".pb-common")).toContainText("Xonotic");
    await page.locator(".pb-selection [data-invite]").click();
    await expect(page.locator(".create-party-friend:checked")).toHaveCount(2);
    expect(errors).toEqual([]);
  }finally{
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
});
