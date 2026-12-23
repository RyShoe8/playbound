const {test,expect,_electron}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");

test("a crafted picture or a photo can be chosen from My profile",async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-picture-"));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_SHELF:"1",PLAYBOUND_SMOKE_PICTURES:"1",PLAYBOUND_PREVIEW:"",PLAYBOUND_REDESIGN:"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  const args=[path.join(__dirname,"entry.js")];
  if(process.platform==="linux"&&process.env.CI)args.push("--no-sandbox");
  let app;
  try{
    app=await _electron.launch({args,env});
    const page=await app.firstWindow();
    await page.locator("#site-account").click();
    const choose=page.getByRole("button",{name:"Choose profile picture"});
    await choose.click();
    const dialog=page.getByRole("dialog",{name:"Choose a profile picture"});
    await expect(dialog.locator(".pp-tile")).toHaveCount(50);
    await expect(dialog.getByRole("button",{name:"Save picture"})).toBeDisabled();
    await dialog.getByRole("button",{name:"Pocket Dragon"}).click();
    if(process.env.PB_SHOT)await page.screenshot({path:process.env.PB_SHOT+"-dialog.png"});
    await dialog.getByRole("button",{name:"Save picture"}).click();
    await expect(dialog).toHaveCount(0);
    await expect(choose.locator("img")).toHaveAttribute("src",/dragon\.svg$/);
    await expect(page.locator("#site-account-avatar img")).toHaveAttribute("src",/dragon\.svg$/);
    expect(await page.locator("#site-account-avatar img").evaluate(img=>img.decode().then(()=>img.naturalWidth))).toBeGreaterThan(0);
    if(process.env.PB_SHOT)await page.screenshot({path:process.env.PB_SHOT+"-profile.png"});

    // A photo crosses to the main process as bytes, and a refusal stays on screen.
    await choose.click();
    await dialog.locator("input[type=file]").setInputFiles(path.join(__dirname,"../../../platform/public/library-owned/northline.webp"));
    await expect(dialog.getByText("Your photo")).toBeVisible();
    await dialog.getByRole("button",{name:"Save picture"}).click();
    await expect(dialog.getByRole("alert")).toHaveText(/^\d+ bytes of image\/webp at 50$/);
    await dialog.getByRole("button",{name:"Use my initial"}).click();
    await dialog.getByRole("button",{name:"Save picture"}).click();
    await expect(page.locator("#site-account-avatar img")).toHaveCount(0);
    await expect(page.locator("#site-account-avatar")).toHaveText("SM");
  }finally{
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
});
