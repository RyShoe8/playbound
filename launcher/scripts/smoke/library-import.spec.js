const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("a local library can be reviewed, added offline and undone without a store login", async ({},testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-local-import-"));
  const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_SMOKE_IMPORT:"combined"};
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(__dirname,"entry.js")];
  if (process.platform === "linux" && process.env.CI) args.push("--no-sandbox");
  let app;
  try {
    app = await _electron.launch({args, env});
    const page = await app.firstWindow();
    await page.locator('[data-view="library"]').first().click();
    const open = async () => {
      await page.locator(".pb-add-menu summary").click();
      await page.locator(".pb-add-menu").getByRole("button", {name:"Import your games"}).click();
    };
    await open();
    const panel = page.locator("#library-add-panel");
    await expect(panel).toContainText("2 not installed · 1 to review");
    await expect(panel.locator(".library-scan-review")).not.toHaveAttribute("open");
    await page.screenshot({path:testInfo.outputPath("local-import.png")});
    await panel.getByText("Review games (3)").click();
    await expect(panel.locator("label").filter({hasText:"Unverified Title"}).locator("input")).not.toBeChecked();
    await panel.getByRole("button",{name:"Add 2 games"}).click();
    // Importing stays on the current shelf and offers the imported games.
    await page.getByRole("button",{name:"View imported games"}).click();
    await expect(page.locator("#library-section-name")).toHaveText("Owned");
    await expect(page.locator("#library-list")).toContainText("Galaxy Adventure");
    await expect(page.locator("#library-list")).toContainText("Steam History");
    await expect(page.locator("#library-list")).not.toContainText("Unverified Title");
    await expect(page.locator("#library-list .pb-face")).toHaveCount(2);
    expect(app.windows()).toHaveLength(1);
    await open();
    await expect(panel).toContainText("1 to review");
    await panel.getByRole("button",{name:"Undo last import"}).click();
    await expect(panel).toBeHidden();
    expect(await page.evaluate(async () => (await window.playbound.localLibrary()).games.length)).toBe(0);
  } finally {
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
});

test("imports a large external Steam library, filters all games and undoes without deleting files", async () => {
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
    await expect(page.getByRole("heading",{name:"Welcome back, Smoke User"})).toBeVisible();
    await page.locator('[data-view="library"]').first().click();
    await page.locator("#sidebar").getByRole("button", {name:"Owned", exact:true}).click();
    const addGames = page.locator(".pb-add-menu summary");
    await expect(page.getByRole("button",{name:"Import your games"})).toBeHidden();
    await expect(page.locator("#library-owned")).toBeHidden();
    await addGames.click();
    await page.locator(".pb-add-menu").getByRole("button",{name:"Store accounts"}).click();
    const accounts = page.locator("#library-owned");
    await expect(accounts).toBeVisible();
    await expect(accounts.getByRole("button",{name:"Sync libraries on this device"})).toBeVisible();
    await expect(page.locator("#library-section-name")).toHaveText("Owned");
    await accounts.getByRole("button", {name:"Close", exact:true}).first().click();
    await expect(addGames).toBeFocused();
    await page.locator("#sidebar").getByRole("button", {name:"Installed", exact:true}).click();
    await expect(page.locator("#library-section-name")).toHaveText("Library");
    await expect(page.locator("#library-owned")).toBeHidden();
    await expect(page.locator("#pb-ownership [data-import]")).toBeHidden();
    await expect(page.locator("#library-order")).toHaveCount(0);
    await addGames.click();
    await page.locator(".pb-add-menu").getByRole("button",{name:"Import your games"}).click();
    await page.getByRole("button",{name:"Add all 125 games"}).click();
    await expect(page.locator("#library-list .library-game-block")).toHaveCount(125);
    await expect(page.locator("#library-count")).toHaveText("125 games · 0 editions · 0 mods installed here");
    const first=page.locator("#library-list .pb-face").first();
    await expect(first).toBeVisible();
    await expect(page.locator("#library-list .library-card-head").first()).toBeHidden();
    await first.click();
    const current=page.locator(".pb-current");
    await expect(current.locator(".library-card-head")).toBeVisible();
    await current.getByRole("button",{name:/Favorite/}).click();
    await expect(current.getByLabel("Collection name")).toHaveCount(0);
    await expect(current.locator(".pb-hubbar").getByRole("button",{name:"Save",exact:true})).toHaveCount(0);
    await current.getByRole("button",{name:/← Library/}).click();
    await expect(first.locator('strong [data-icon="favorites"]')).toBeVisible();
    const filter = page.getByRole("searchbox", {name:"Filter by game name"});
    await expect(page.getByRole("navigation",{name:"Library pages"})).toHaveCount(0);
    await filter.fill(" FiXtUrE 125 ");
    await expect(page.locator("#library-list .pb-face")).toHaveCount(1);
    await expect(first).toContainText("Fixture 125");
    await filter.fill("missing title");
    await page.getByRole("button",{name:"Clear filters"}).click();
    await expect(filter).toHaveValue("");
    await expect(page.locator("#library-list .pb-face")).toHaveCount(125);
    await expect(page.locator("#global-search-input")).toHaveAccessibleName("Search all of PlayBound");
    await expect(page.locator("#library-genre option").first()).toHaveText("All genres (125)");
    await expect(page.locator("#library-list")).toContainText("Fixture 125");
    await addGames.click();
    await page.locator(".pb-add-menu").getByRole("button",{name:"Import your games"}).click();
    await expect(page.locator("#library-scan-block")).toContainText("Your library is up to date");
    await expect(page.locator("#btn-add-scanned")).toHaveCount(0);
    await expect(page.locator("#library-add-panel .pb-store-imports")).toHaveCount(0);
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
