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
    // The account label can render before the keyboard module registers F9.
    await page.waitForLoadState("domcontentloaded");
    const panel=page.locator("dialog.xp");
    for(let i=0;i<10;i++){
      await page.keyboard.press("F9");
      await expect(panel).toHaveCount(1);
      await page.keyboard.press("F9");
      await expect(panel).toHaveCount(0);
    }
    await page.keyboard.press("F9");
    await expect(panel.getByRole("heading",{name:"Control Center"})).toBeVisible();
    // Wait until the dialog has grouped and positioned the controls.
    await expect(panel.getByRole("group",{name:"Visible sections"})).toBeHidden();
    await panel.getByRole("button",{name:"Customize"}).click();
    await expect(panel.getByRole("group",{name:"Visible sections"})).toBeVisible();
    await panel.getByRole("button",{name:"Done",exact:true}).click();
    await panel.locator("summary").filter({hasText:"Transfer controls"}).click();
    await panel.getByRole("button",{name:"Pause",exact:true}).click();
    await panel.getByRole("button",{name:"Resume",exact:true}).click();
    const speed = panel.getByRole("button",{name:"Unlimited"});
    await speed.click();
    await expect(speed).toHaveAttribute("aria-expanded","true");
    await panel.getByRole("option",{name:"5 MiB/s",exact:true}).click();
    await expect(panel.getByLabel("Speed limit")).toHaveValue("5");
    await panel.getByRole("button",{name:"Settings",exact:true}).click();
    const prefs=page.locator("#view-settings");
    await expect(prefs).not.toContainText("Amiga Kickstart ROM");
    const field=page.locator("#set-overlay-shortcut");
    await expect(field).toHaveValue(/^(Ctrl|⌘) \+ P$/);
    await field.press("Control+Shift+K");
    await expect(field).toHaveValue(process.platform === "darwin" ? "Ctrl + ⇧ + K" : "Ctrl + Shift + K");
    await field.press("Escape");
    await expect(field).toHaveValue(/^(Ctrl|⌘) \+ P$/);
    const hub=prefs.getByRole("navigation",{name:"Settings sections"});
    const grouped=await hub.count()>0;
    if(grouped) {
      await hub.getByText("Account & alerts").click();
      await expect(prefs.locator("#set-tray-party-notifs")).toBeVisible();
      await hub.getByText("This PC").click();
      await expect(prefs.locator('[data-preference=device]').first()).toBeVisible();
      await hub.getByText("Help").click();
      await expect(prefs.locator("#set-btn-bug")).toBeVisible();
      await hub.getByText("Installs & updates").click();
      await expect(prefs.locator("#set-btn-dir")).toBeVisible();
    }
    await prefs.getByRole("button",{name:"Any time"}).click();
    await prefs.getByRole("option",{name:"2 AM – 8 AM",exact:true}).click();
    if(grouped) await hub.getByText("Gameplay").click();
    const quiet=prefs.getByRole("button",{name:"Quiet launch"});
    await expect(quiet).toHaveText("On");
    await quiet.click();
    await expect(quiet).toHaveText("Off");
    await page.keyboard.press("F9");
    await panel.getByText("Enter TV Mode").click();
    await expect(page.locator("body")).toHaveClass(/xp-tv/);
    await expect(page.locator("#view-library")).toBeVisible();
    // Electron dispatches the modal close event asynchronously. Wait for the old
    // panel to be removed before toggling F9 or checking the new controls.
    await expect(panel).toHaveCount(0);
    await page.keyboard.press("F9");
    await panel.getByText("Transfer controls",{exact:true}).click();
    await expect(panel.getByLabel("Speed limit")).toHaveValue("5");
    await expect(panel.getByText("Update schedule")).toHaveCount(0);
    await panel.getByRole("button",{name:"Search",exact:true}).click();
    await panel.getByRole("button",{name:"A",exact:true}).click();
    await expect(panel.locator("output")).toHaveText("A");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await page.keyboard.press("F10");
    await expect(page.locator("body")).not.toHaveClass(/xp-tv/);
    await page.keyboard.press("F9");
    await panel.getByRole("button",{name:"Settings",exact:true}).click();
    await expect(quiet).toHaveText("Off");
    await expect(prefs.getByLabel("Update schedule")).toHaveValue("night");
    await expect(panel).toHaveCount(0);
    // Exercise the controller polling path with a standard gamepad in the isolated renderer.
    const press=await require("./controller-fixture").connectPad(page);
    await press(4,5);
    await expect(panel.getByRole("heading",{name:"Control Center"})).toBeVisible();
    await press(1);
    await expect(panel).toHaveCount(0);
    const swap=prefs.getByRole("button",{name:"Swap confirm and back",exact:true});
    if(grouped)await hub.getByText("Gameplay").click();
    await swap.click();
    await expect(swap).toHaveAttribute("aria-pressed","true");
    for(let i=0;i<10;i++){
      await press(4,5);
      await expect(panel).toHaveCount(1);
      await press(0);
      await expect(panel).toHaveCount(0);
    }
    await page.evaluate(()=>{delete navigator.getGamepads;delete document.hasFocus;delete window.buttons;});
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
