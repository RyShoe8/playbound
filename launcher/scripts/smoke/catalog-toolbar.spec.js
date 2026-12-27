const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("catalog controls keep counts, filter state and existing cards in sync", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-catalog-"));
  const env = {
    ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_REDESIGN: "1", PLAYBOUND_PREVIEW: "",
    PLAYBOUND_SMOKE_SHELF: "1", PLAYBOUND_SMOKE_LARGE: "1",
    PLAYBOUND_SMOKE_EDITIONS: "1", PLAYBOUND_SMOKE_CATALOG: "1",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(__dirname, "entry.js")];
  if (process.platform === "linux" && process.env.CI) args.push("--no-sandbox");
  let app;
  try {
    app = await _electron.launch({args, env});
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await expect(page.locator(".pb-home-lead")).toBeVisible();
    const view = page.locator(".view.active");
    const nav = name => page.locator('#sidebar [data-view="' + name + '"]').first().click();
    const count = async n => {
      await expect(view.locator(".view-title + .catalog-total")).toHaveText(String(n));
      await expect(view.locator(".game-grid .game-card")).toHaveCount(n);
    };
    const open = key => view.locator('[data-filter="' + key + '"]').click();
    const choose = value => view.locator('.catalog-option[data-value="' + value + '"]').click();
    await nav("games");
    await count(255);
    await expect(view.locator(".pb-browse-links")).toHaveCount(0);
    const performance = view.locator(".catalog-performance select");
    const rating = value => performance.selectOption(value, { force: true });
    await rating("Absolute Overkill");
    await count(1);
    await rating("recommended");
    await count(2);
    await rating("Make Some Room");
    await count(1);
    await view.locator("[data-reset]").click();
    await count(255);
    await open("genres");
    await view.locator(".catalog-find").fill("Strat");
    await choose("Strategy");
    await view.locator("[data-done]").click();
    await count(243);
    await open("features");
    await expect(view.locator('[data-value="Controller"] .catalog-option-count')).toHaveText("243");
    await choose("Controller");
    await page.keyboard.press("Escape");
    await view.locator(".catalog-query").fill("Catalog game 15");
    await count(11);
    await open("sort");
    await choose("reverse");
    await expect(view.locator(".card-title-text").first()).toHaveText("Catalog game 159");
    await view.locator("[data-quick=active]").click();
    await count(11);
    await view.locator(".game-card").first().evaluate(el => { window.originalCard = el; });
    await view.locator("[data-layout=list]").click();
    await view.locator("[data-layout=grid]").click();
    expect(await view.locator(".game-card").first().evaluate(el => el === window.originalCard)).toBe(true);

    await nav("editions");
    await count(1);
    await rating("Might Chug");
    await count(1);
    await rating("Absolute Overkill");
    await count(0);
    await rating("");
    await count(1);
    await open("base");
    await choose("smoke-fixture");
    await view.locator("[data-done]").click();
    await count(1);
    await view.locator(".catalog-query").fill("no edition");
    await count(0);
    await view.locator("[data-reset]").click();
    await count(1);

    await nav("mods");
    await count(85);
    await open("base");
    await choose("catalog-15");
    await view.locator("[data-done]").click();
    await count(84);
    await open("tags");
    await choose("Maps");
    await view.locator("[data-done]").click();
    await count(42);
    await view.locator(".catalog-query").fill("xyz");
    await count(0);
    await view.locator("[data-reset]").click();
    await count(85);
    await nav("games");
    await count(11);
    await view.locator("[data-reset]").click();
    await count(255);
    expect(errors).toEqual([]);
  } finally {
    await app?.close();
    fs.rmSync(root, {recursive:true, force:true, maxRetries:4});
  }
});
