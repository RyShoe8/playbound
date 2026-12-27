const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("install on device waits for a selection and a local confirmation", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"pb-device-"));
  const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_REDESIGN:"1", PLAYBOUND_SMOKE_DEVICE:"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  try {
    const args = [path.join(__dirname,"entry.js")];
    if (process.platform==="linux" && process.env.CI) args.push("--no-sandbox");
    app = await _electron.launch({args,env});
    const page = await app.firstWindow();
    await expect(page.getByRole("heading",{name:"Welcome back, Smoke User"})).toBeVisible();
    await page.locator('#sidebar [data-view="games"]').click();
    await page.locator("#view-games .card-title-text").first().click();
    await page.getByRole("button",{name:"Install on device"}).click();
    const dialog = page.getByRole("dialog",{name:"Choose a device"});
    await expect(dialog.getByRole("button",{name:/Office/})).toBeVisible();
    await dialog.getByRole("button",{name:/Living room/}).click();
    await expect(dialog).toContainText("Confirm Install on Living room");
    await dialog.getByRole("button",{name:"Cancel request"}).click();
    await expect(dialog).toContainText("Request cancelled");
    await dialog.getByRole("button",{name:"Close"}).click();
    await page.getByRole("button",{name:"Install on device"}).click();
    await dialog.getByRole("button",{name:/Living room/}).click();
    await expect(dialog).toContainText("Confirm Install on Living room");
    await dialog.getByRole("button",{name:"Close"}).click();
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes("index.html")).webContents.send("pc-transfer","ticket"));
    const prompt = page.getByRole("region",{name:"Sent to this PC"});
    await expect(prompt).toContainText("Smoke Fixture Game");
    await expect(page.locator("#act-install")).toBeVisible();
    expect(fs.existsSync(path.join(root,"games","smoke-fixture","SmokeFixture.exe"))).toBe(false);
    await prompt.getByRole("button",{name:"Install",exact:true}).click();
    await expect(page.locator("#act-play")).toBeVisible();
    expect(fs.existsSync(path.join(root,"games","smoke-fixture","SmokeFixture.exe"))).toBe(true);
  } finally {
    if (app) await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  }
});
