const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("imports a large external Steam library, searches and undoes without deleting files", async () => {
  test.setTimeout(120000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-import-"));
  let app;
  try {
    const steamapps = path.join(root,"steamapps");
    for (let id = 1; id <= 125; id++) {
      const title = "Fixture " + String(id).padStart(3,"0");
      fs.mkdirSync(path.join(steamapps,"common",title), {recursive:true});
      fs.writeFileSync(path.join(steamapps,`appmanifest_${id}.acf`),
        `"AppState"\n{\n"appid" "${id}"\n"name" "${title}"\n"StateFlags" "4"\n"installdir" "${title}"\n}`);
    }
    const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_SMOKE_IMPORT:"1"};
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname,"entry.js")];
    if (process.platform === "linux" && process.env.CI) args.push("--no-sandbox");
    app = await _electron.launch({args,env});
    const page = await app.firstWindow();
    page.on("pageerror", error => console.error(error.message));
    await page.locator('[data-view="library"]').first().click();
    await page.getByRole("button",{name:"Find installed games"}).click();
    await page.getByRole("button",{name:"Add all 125 games"}).click();
    await expect(page.locator("#library-list .library-game-block")).toHaveCount(60);
    await page.getByRole("searchbox",{name:"Search library",exact:true}).fill("Fixture 125");
    await expect(page.locator("#library-list .library-game-block")).toHaveCount(1);
    await expect(page.locator("#library-list")).toContainText("Fixture 125");
    await page.getByRole("button",{name:"Find installed games"}).click();
    await expect(page.locator(".library-scan-pick")).toHaveCount(0);
    await page.getByRole("button",{name:"Undo last import"}).click();
    await expect(page.locator("#library-list")).toContainText("No games yet");
    expect(fs.existsSync(path.join(steamapps,"appmanifest_125.acf"))).toBe(true);
  } finally {
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
});
