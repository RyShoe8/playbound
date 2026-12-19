const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("imports a large external Steam library, pages and undoes without deleting files", async () => {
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
    await page.locator("#sidebar").getByRole("button", {name:"Owned", exact:true}).click();
    // Owned keeps the Installed layout; store imports open from the header button.
    await expect(page.getByRole("button",{name:"Find installed games"})).toBeHidden();
    await expect(page.locator("#library-owned")).toBeHidden();
    await page.getByRole("button",{name:"Import store libraries"}).click();
    await expect(page.locator("#library-owned summary")).toHaveText("Import store libraries");
    await expect(page.locator("#library-owned")).toContainText("Sync libraries on this device");
    await page.locator("#sidebar").getByRole("button", {name:"Installed", exact:true}).click();
    await expect(page.locator("#library-owned")).toBeHidden();
    await expect(page.getByRole("button",{name:"Import store libraries"})).toBeHidden();
    await expect(page.locator("#library-order")).toHaveCount(0);
    await page.getByRole("button",{name:"Find installed games"}).click();
    await page.getByRole("button",{name:"Add all 125 games"}).click();
    await expect(page.locator("#library-list .library-game-block")).toHaveCount(60);
    await expect(page.locator("#library-count")).toHaveText("125 games · 0 editions · 0 mods installed here");
    const first=page.locator("#library-list .pb-face").first();
    await expect(first).toBeVisible();
    await expect(page.locator("#library-list .library-card-head").first()).toBeHidden();
    await first.click();
    const current=page.locator(".pb-current");
    await expect(current.locator(".library-card-head")).toBeVisible();
    await current.getByRole("button",{name:/Favorite/}).click();
    await current.getByLabel("Collection name").fill("Game night");
    await current.getByRole("button",{name:"Save",exact:true}).click();
    await current.getByRole("button",{name:/← Library/}).click();
    await expect(first).toContainText("★");
    await page.locator('[data-for="pb-collection"] button.premium-select-btn').click();
    await page.getByRole("option",{name:"Game night"}).click();
    await expect(page.locator("#library-list .pb-face")).toHaveCount(1);
    await page.locator('[data-for="pb-collection"] button.premium-select-btn').click();
    await page.getByRole("option",{name:"Collections",exact:true}).click();
    const pager = page.getByRole("navigation", { name: "Library pages" });
    await expect(pager.getByRole("button", { name: "Previous" })).toBeDisabled();
    await pager.getByRole("button", { name: "Next" }).click();
    await expect(pager).toContainText("Page 2 of 3");
    await pager.getByRole("button", { name: "Next" }).click();
    await expect(page.locator("#library-list .library-game-block")).toHaveCount(5);
    await expect(pager.getByRole("button", { name: "Next" })).toBeDisabled();
    await pager.getByRole("button", { name: "Previous" }).click();
    await expect(pager).toContainText("Page 2 of 3");
    await expect(page.locator("#library-filter, #library-owned input[type=search]")).toHaveCount(0);
    await expect(page.locator("#global-search-input")).toHaveAccessibleName("Search all of PlayBound");
    await expect(page.locator("#library-genre option").first()).toHaveText("All genres");
    await pager.getByRole("button", { name: "Next" }).click();
    await expect(page.locator("#library-list")).toContainText("Fixture 125");
    await page.getByRole("button",{name:"Find installed games"}).click();
    await expect(page.locator(".library-scan-pick")).toHaveCount(0);
    await page.getByRole("button",{name:"Undo last import"}).click();
    await expect(page.locator("#library-list")).toContainText("No games yet");
    await expect(page.locator("#library-count")).toHaveText("0 games · 0 editions · 0 mods installed here");
    expect(fs.existsSync(path.join(steamapps,"appmanifest_125.acf"))).toBe(true);
  } finally {
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
});
