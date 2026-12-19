const {test,expect,_electron}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
test("RetroAchievements links once and shares the selected console",async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pb-achievements-'));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({args:[path.join(__dirname,'entry.js')],env});
  try {
    const page=await app.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText("Smoke User");
    await page.evaluate(async()=>{
      const {mountRetro}=await import("../../platform/public/library-owned/retroProfile.mjs");
      const games=["NES","SNES"].map((ConsoleName,i)=>({GameID:i+1,ConsoleName,Title:"Game",MaxPossible:20,NumAwarded:i+1,NumAwardedHardcore:0}));
      let data={user:null};
      const request=async action=>{
        if(action?.action==="link")data={user:action.user,total:2,points:11,games,matches:{}};
        if(action?.action==="select")data.matches[action.slug]=action.id;
        if(action?.action==="unlink")data={user:null};
        return data;
      };
      const dialog=document.createElement("dialog");
      document.body.append(dialog);dialog.showModal();
      for(const id of ["first","second"]){
        const el=document.createElement("div");el.id=id;dialog.append(el);
        mountRetro(el,request,"game","Game");
      }
    });
    const first=page.locator("#first"), second=page.locator("#second");
    await first.getByRole('textbox').fill('Rook');
    await first.getByText("Link profile").click();
    await expect(second).toContainText("Rook");
    await first.getByText("Use this version").last().click();
    await expect(second.locator("progress").first()).toHaveAttribute("value","2");
    await expect(second.getByText("View individual achievements")).toBeVisible();
    await second.getByText("Unlink").click();
    await second.getByText("Confirm unlink").click();
    await expect(first.getByText("Link profile")).toBeVisible();
  } finally {await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:4});}
});
