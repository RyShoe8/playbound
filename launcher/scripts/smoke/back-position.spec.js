const {test,expect,_electron}=require("@playwright/test");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
test("Back restores the games list after opening a game twice",async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-back-"));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_EDITIONS:'1'};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({args:[path.join(__dirname,"entry.js")],env});
  try{
    const page=await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    await page.locator('[data-view="games"]').click();
    const card=page.locator("#games-grid .card-title-text").filter({hasText:"Smoke Fixture Game"}).first();
    await expect(card).toBeVisible();
    await page.addStyleTag({content:"#games-grid{margin-top:1550px!important;padding-bottom:1500px!important}"});
    const position=()=>page.locator("#content").evaluate(el=>el.scrollTop);
    for(const offset of [100,180]){
      await card.evaluate((el,y)=>{el.scrollIntoView({block:"center"});document.getElementById("content").scrollTop+=y},offset);
      const before=await position();
      expect(before).toBeGreaterThan(500);
      await card.click();
      await expect(page.locator(".game-media-stage")).toBeVisible();
      await expect.poll(position).toBe(0);
      await expect(page.locator("#detail-editions-list .detail-edition-card")).toHaveCount(1);
      await expect(page.locator("#detail-editions-list")).toContainText("Community Fixture");
      await expect(page.locator("#detail-editions-list")).not.toContainText("Virtual Official");
      await page.locator("#topbar-back-btn").click();
      await expect(card).toBeVisible();
      await expect.poll(position).toBe(before);
      await expect.poll(()=>card.evaluate(el=>el.closest(".game-card")===document.activeElement)).toBe(true);
    }
  }finally{await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:4})}
});

for(const slug of ["crimson-skies","mechwarrior-3"])test(slug+" offers the disc and only lists the actual edition",async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-disc-"));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_DISC:slug,PLAYBOUND_SMOKE_EDITIONS:"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({args:[path.join(__dirname,"entry.js")],env});
  try{
    const page=await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    await page.locator('[data-view="games"]').click();
    await page.locator("#games-grid .card-title-text").filter({hasText:"Smoke Fixture Game"}).first().click();
    await expect(page.locator("#act-get-game")).toHaveText("PC disc on eBay · $14.95");
    await expect(page.locator("#act-install,#install-tab-install,#modal-edition-pick")).toHaveCount(0);
    await expect(page.locator("#detail-editions-list .detail-edition-card")).toHaveCount(1);
    await expect(page.locator("#detail-editions-list")).toContainText("Community Fixture");
  }finally{await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:4})}
});
