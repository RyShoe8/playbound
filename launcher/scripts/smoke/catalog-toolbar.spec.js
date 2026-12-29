const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("catalog controls line up and keep counts, sorting and filters in sync", async () => {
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
    // Grid is the only layout, and every control in a row shares one centre line.
    await expect(view.locator("[data-layout]")).toHaveCount(0);
    const middle = selector => view.locator(selector).evaluate(el => {
      const box = el.getBoundingClientRect();
      return Math.round(box.top + box.height / 2);
    });
    const width = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setContentSize(1440, 800);
      return win.getContentSize()[0];
    });
    if (width >= 1440) {
      await expect.poll(async () => await middle(".catalog-performance .premium-select-btn") - await middle('[data-filter="genres"]')).toBe(0);
    }
    expect(Math.abs(await middle(".catalog-performance .games-filter-label") - await middle(".catalog-performance .premium-select-btn"))).toBeLessThanOrEqual(1);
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
    const first = title => expect(view.locator(".card-title-text").first()).toHaveText(title);
    await open("sort");
    await choose("newest");
    await first("Catalog game 20");
    await open("sort");
    await choose("year");
    await first("Catalog game 21");
    await expect(view.locator('[data-filter="sort"]')).toHaveText(/Sort by: Release year/);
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

    await nav("editions");
    await count(1);
    const quick = view.locator("[data-quick]");
    await expect(quick).toHaveText(["Owned Games", "Multiplayer", "Has players", "Controller"]);
    expect(await middle("[data-quick=owned]")).toBeLessThan(await middle(".catalog-performance .premium-select-btn"));
    await expect(quick.first()).toHaveAttribute("aria-pressed", "true");
    const badge = view.locator(".game-grid .card-price-in-library");
    await expect(badge).toHaveText("In Library");
    await expect(badge).toBeHidden();
    await quick.first().click();
    await expect(quick.first()).toHaveAttribute("aria-pressed", "false");
    await expect(badge).toBeVisible();
    await app.evaluate(() => { process.env.PLAYBOUND_SMOKE_BASE_OWNED = "0"; });
    await quick.first().click();
    await expect(quick.first()).toHaveAttribute("aria-pressed", "true");
    await expect(view.locator(".catalog-install-status")).toHaveText("");
    await count(0);
    await view.getByRole("button", {name:"Show all editions"}).click();
    await count(1);
    await app.evaluate(() => { process.env.PLAYBOUND_SMOKE_BASE_OWNED = "1"; });
    await quick.first().click();
    await count(1);
    await quick.nth(2).click();
    await count(0);
    await view.locator("[data-reset]").click();
    await expect(view.locator('[data-quick][aria-pressed="true"]')).toHaveCount(0);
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
