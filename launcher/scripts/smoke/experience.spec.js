const {test,expect,_electron}=require("@playwright/test");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
test("Control Center, startup preferences and TV library",async()=>{
  test.setTimeout(75000);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-xp-"));
  let app;
  try{
    const env={...process.env,PLAYBOUND_SMOKE_ROOT:root};
    delete env.ELECTRON_RUN_AS_NODE;
    app=await _electron.launch({args:[path.join(__dirname,"entry.js")],env});
    const page=await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    await page.keyboard.press("F9");
    const panel=page.locator("dialog.xp");
    await expect(panel.getByRole("heading",{name:"Control Center"})).toBeVisible();
    await panel.getByRole("button",{name:"Pause",exact:true}).click();
    await panel.getByRole("button",{name:"Resume",exact:true}).click();
    await panel.getByRole("button",{name:"Unlimited"}).click();
    await panel.getByRole("option",{name:"5 MiB/s",exact:true}).click();
    await panel.getByRole("button",{name:"Any time"}).click();
    await panel.getByRole("option",{name:/Midnight/}).click();
    const quiet=panel.getByRole("button",{name:"Quiet launch"});
    await expect(quiet).toHaveText("On");
    await quiet.click();
    await expect(quiet).toHaveText("Off");
    await panel.getByText("Enter TV Mode").click();
    await expect(page.locator("body")).toHaveClass(/xp-tv/);
    await expect(page.locator("#view-library")).toBeVisible();
    // Electron dispatches the modal close event asynchronously. Wait for the old
    // panel to be removed before toggling F9 or checking the new controls.
    await expect(panel).toHaveCount(0);
    await page.keyboard.press("F9");
    await expect(panel.getByLabel("Speed limit")).toHaveValue("5");
    await expect(panel.getByLabel("Automatic game updates")).toHaveValue("night");
    await panel.getByRole("button",{name:"Search",exact:true}).click();
    await panel.getByRole("button",{name:"A",exact:true}).click();
    await expect(panel.locator("output")).toHaveText("A");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await page.keyboard.press("F10");
    await expect(page.locator("body")).not.toHaveClass(/xp-tv/);
    await page.keyboard.press("F9");
    await expect(quiet).toHaveText("Off");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    // Exercise the controller polling path with a standard gamepad in the isolated renderer.
    await page.evaluate(()=>{
      Object.defineProperty(document,"hasFocus",{configurable:true,value:()=>true});
      Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[{
        mapping:"standard",axes:[0,0],buttons:Array.from({length:16},(_,i)=>({pressed:window.pressed.includes(i)}))
      }]});
      window.pressed=[4,5];
      window.dispatchEvent(new Event("focus"));
    });
    await expect(panel.getByRole("heading",{name:"Control Center"})).toBeVisible();
    await page.evaluate(()=>{window.pressed=[1];});
    await expect(panel).toHaveCount(0);
    await page.evaluate(()=>{delete navigator.getGamepads;delete document.hasFocus;delete window.pressed;});
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent("pb-profile",{detail:{
      game:{slug:"custom-steam-123",title:"Imported demo",store:"Steam",genres:["Adventure"]}
    }})));
    await expect(panel.getByText("Imported demo")).toBeVisible();
    await expect(panel.getByText("Steam · Adventure")).toBeVisible();
    await expect(panel.locator("progress")).toHaveCount(3);
    await page.keyboard.press("Escape");
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.webContents.send("play-experience",{slug:"demo",phase:"preparing",title:"Launch demo"})));
    await expect(page.getByText("Launch demo")).toBeVisible();
    await page.getByText("Hide launch screen").click();
    await expect(page.locator(".xp-curtain")).toHaveCount(0);
  }finally{
    if(app)await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
});