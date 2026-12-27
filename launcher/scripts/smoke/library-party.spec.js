const {test,expect,_electron}=require("@playwright/test");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
test("Library opens the created lobby and lets the host scroll filtered games",async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-library-party-"));
  let app;
  try{
    const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_LIBRARY_PARTY:"1",PLAYBOUND_REDESIGN:"1"};
    delete env.ELECTRON_RUN_AS_NODE;
    app=await _electron.launch({args:[path.join(__dirname,"entry.js")],env});
    const page=await app.firstWindow();
    page.setDefaultTimeout(8000);
    await expect(page.locator("#pb-recent button").first()).toBeVisible();
    await page.locator("#sidebar [data-view=library]").first().click();
    await page.locator("#library-list .pb-face").filter({hasText:"Xonotic"}).click();
    await page.locator("#library-list .pb-current .btn-lib-party").first().click();
    const panel=page.locator("#friends-party-area");
    await expect(page.locator("#view-library")).toBeVisible();
    await expect(page.locator("#mp-live-party #friends-party-area")).toHaveCount(1);
    await expect(panel).toBeFocused();
    await expect(panel).toContainText("Community slots available: 0");
    await page.locator("#party-genre-select").selectOption("Action",{force:true});
    await page.locator("#party-game-input").click();
    const list=page.locator("#party-game-list");
    await list.hover();
    await page.mouse.wheel(0,600);
    await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
    await expect(list.getByRole("option").last()).toBeInViewport();
  }finally{
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
});
