const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");

test("large catalog can navigate through events, games and library without rebuilding dropdowns or cards", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-large-"));
  const env = { ...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_SMOKE_SHELF:"1", PLAYBOUND_SMOKE_LARGE:"1" };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({args:[path.join(__dirname, "entry.js")], env});
  try {
    const page = await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    await page.evaluate(() => {
      window.paintCounts = { options:0, cards:0 };
      new MutationObserver(records => {
        for(const {target, addedNodes} of records) {
          if(target.id === "games-grid") window.paintCounts.cards += addedNodes.length;
          if(target.classList?.contains("premium-select-dropdown") && target.parentNode?.querySelector("#event-game")) {
            window.paintCounts.options += addedNodes.length;
          }
        }
      }).observe(document.body, {subtree:true, childList:true});
    });
    const visit = async (view, selector, count) => {
      const started = Date.now();
      await page.locator("#sidebar [data-view="+view+"]").first().click();
      await expect(page.locator(".view.active "+selector)).toHaveCount(count);
      console.log(view, Date.now()-started, "ms");
    };
    await visit("events","#event-game option",256);
    expect(await page.evaluate(()=>window.paintCounts.options)).toBe(0);
    await page.locator("#btn-create-event").click();
    const picker = page.locator('.premium-select[data-for="event-game"]');
    await picker.locator(".premium-select-btn").click();
    await expect(picker.locator(".premium-select-item")).toHaveCount(256);
    await picker.locator('[data-value="catalog-40"]').click();
    await expect(page.locator("#event-game")).toHaveValue("catalog-40");
    await page.locator("#btn-cancel-create-event").click();
    await visit("games","#games-grid .card-playing",255);
    const counts = await page.evaluate(()=>window.paintCounts);
    console.log(counts);
    // Event picker checks can outlive the eight-second installed-cache TTL
    // on busy CI runners. Start the reuse check with a fresh inventory read.
    await page.evaluate(async () => {
      const {cacheInvalidate} = await import("./cache.js");
      cacheInvalidate("installed");
    });
    await visit("library","#library-list .pb-cell",100);
    await page.evaluate(() => { window.initialCell = document.querySelector("#library-list .pb-cell"); });
    await visit("games","#games-grid .game-card",255);
    await visit("library","#library-list .pb-cell",100);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await page.evaluate(() => window.initialCell === document.querySelector("#library-list .pb-cell"))).toBe(true);
    await visit("games","#games-grid .game-card",255);
    await page.evaluate(async () => { (await import("./cache.js")).cacheInvalidate("installed"); });
    await visit("library","#library-list .pb-cell",100);
    await expect.poll(() => page.evaluate(() => window.initialCell.isConnected)).toBe(false);
    await visit("games","#games-grid .game-card",255);
    if(await page.locator("[data-filter=genres]").count()){
      await page.locator("[data-filter=genres]").click();
      await page.locator(".catalog-menu [data-value=Strategy]").click();
      await page.keyboard.press("Escape");
    } else await page.locator("#games-genre-pills [data-genre=Strategy]").click();
    await expect(page.locator("#games-grid .game-card")).toHaveCount(243);
    await visit("events","#event-game option",256);
    expect(counts.cards).toBe(255);
    expect(counts.options).toBe(256);
  } finally {
    await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
});
