const {test,expect,_electron}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");

test("an offline linked computer can be renamed from Devices",async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-rename-"));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_REVISION:"1",PLAYBOUND_PREVIEW:"",PLAYBOUND_REDESIGN:"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  const args=[path.join(__dirname,"entry.js")];
  if(process.platform==="linux"&&process.env.CI)args.push("--no-sandbox");
  let app;
  try{
    app=await _electron.launch({args,env});
    const page=await app.firstWindow();
    await page.locator('#sidebar [data-view="couch"]').first().click();
    const list=page.locator("#pb-pc-list");
    await expect(list).toContainText("DESKTOP-EXAMPLE");
    await list.getByRole("button",{name:"Rename DESKTOP-EXAMPLE"}).click();
    const field=list.getByRole("textbox",{name:"New name for DESKTOP-EXAMPLE"});
    await expect(field).toBeFocused();
    await field.press("Escape");
    await expect(field).toHaveCount(0);
    await list.getByRole("button",{name:"Rename DESKTOP-EXAMPLE"}).click();
    await field.fill("fail");
    await field.press("Enter");
    await expect(list.getByRole("status")).toContainText("Couldn’t save the name");
    if(process.env.PB_SHOT)await page.screenshot({path:process.env.PB_SHOT+"-edit.png"});
    await field.fill("Laptop");
    await list.getByRole("button",{name:"Save name"}).click();
    await expect(list.getByRole("button",{name:"Rename Laptop"})).toBeVisible();
    await expect(list).not.toContainText("DESKTOP-EXAMPLE");
    if(process.env.PB_SHOT)await page.screenshot({path:process.env.PB_SHOT+"-done.png"});
  }finally{
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
});
