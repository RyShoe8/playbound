const { test, expect, _electron } = require('@playwright/test');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
test('Games reveals Editions and the shared browse page keeps edition identity', async () => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-editions-'));
 // Source-mode Electron doesn't have the packaged redesign metadata.
 const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_SMOKE_EDITIONS:'1', PLAYBOUND_REDESIGN:'1', PLAYBOUND_PREVIEW:''}; delete env.ELECTRON_RUN_AS_NODE;
 let app;
 try {
  const args=[path.join(__dirname,'entry.js')]; if(process.platform==='linux' && process.env.CI) args.push('--no-sandbox');
  app=await _electron.launch({args,env}); const page=await app.firstWindow();
  await expect(page.getByRole('heading', { name: 'Welcome back, Smoke User' })).toBeVisible();
  // Detail pages must not inset the launcher window or move the navigation.
  const shellBounds = () => page.evaluate(() => ['#app', '#sidebar', '#content'].map(selector => {
    const el = document.querySelector(selector);
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height, border: getComputedStyle(el).borderWidth };
  }));
  const homeBounds = await shellBounds();
  await expect(page.locator("#nav-editions")).toBeVisible();
  await page.locator('#sidebar [data-view="games"]').click();
  await expect(page.locator('#nav-editions')).toBeVisible();
  await page.locator('#nav-editions').click();
  await expect(page.locator('#view-editions .view-title')).toHaveText('Editions');
  await expect(page.locator('#view-editions .card-title-text')).toHaveText(['Community Fixture']);
  await expect(page.locator('#view-editions .edition-base-title')).toHaveText('Smoke Fixture Game');
  await expect(page.locator('#view-editions .card-price')).toHaveText('');
  await expect(page.locator('#view-editions .card-sale-corner')).toHaveCount(0);
  await expect(page.locator('#games-count')).toHaveText('1');
  await page.locator('#view-editions .card-title-text').click();
  await expect(page.locator('#view-edition-detail')).toHaveClass(/active/);
  const editionTimes = page.locator('#view-edition-detail .detail-overview-sidebar > .game-completion');
  await expect(editionTimes).toBeVisible();
  const editionPage = page.locator('#view-edition-detail');
  await expect(editionPage.locator('.detail-overview-main .catalog-story')).toContainText('An alternative campaign.');
  await expect(editionPage.locator('.detail-overview-sidebar #edition-hw-compat')).toBeVisible();
  await expect(editionPage.locator('.detail-overview-sidebar .game-specs')).toContainText('8 GB RAM');
  await expect(page.locator('#view-edition-detail .play-desk .game-heading .desk-meta')).toBeVisible();
  expect(await shellBounds()).toEqual(homeBounds);
  if (process.env.PLAYBOUND_DESK_CAPTURE) await page.screenshot({path:path.join(os.tmpdir(),'pb-electron-edition.png')});
  await expect(page.locator('#nav-editions')).toBeHidden();
  await expect(page.locator('#nav-mods')).toBeHidden();
  await expect(editionPage.locator('.desk-meta').first()).toContainText('Co-op campaign');
  await expect(editionPage.locator('[data-add-base]').first()).toBeVisible();
  await expect(editionTimes).toContainText('45 min');
  await expect(editionTimes).not.toContainText('23 h');
  await expect(page.locator('#view-edition-detail .edition-prerequisite').first()).toContainText('Smoke Fixture Game is required');
  await expect(page.locator('#edition-install,#install-tab-install-btn')).toHaveCount(0);
  await page.locator('[data-open-required-base]').first().click();
  await expect(page.locator('#view-game-detail')).toHaveClass(/active/);
  await page.locator('#sidebar [data-view="games"]').click();
  await expect(page.locator('#view-games .view-title')).toHaveText('Games');
  await expect(page.locator('#view-games .card-title-text')).toHaveText(['Smoke Fixture Game']);
  await page.locator('#view-games .card-title-text').click();
  // Overview shows the media and summary; other tabs keep the actions beside the title.
  const gamePage = page.locator('#view-game-detail');
  await expect(page.locator('#nav-editions')).toBeHidden();
  await expect(page.locator('#nav-mods')).toBeHidden();
  await expect(gamePage.locator('.detail-overview-sidebar')).toContainText('Release year 2002');
  await expect(gamePage.locator('.detail-overview-sidebar')).toContainText('Released on PlayBound Dec 25, 2026');
  const gameTimes = gamePage.locator('.detail-overview-sidebar > .game-completion');
  await expect(gameTimes).toBeVisible();
  await expect(gamePage.locator('.detail-overview-sidebar #detail-hw-compat')).toBeVisible();
  const pc = gamePage.locator('.detail-overview-sidebar .game-specs');
  await expect(pc).toContainText('Fixture graphics');
  await expect(pc).toContainText('Minimum 4 GB');
  await expect(pc).toContainText('250 MB storage');
  await expect(pc.locator('.pc-fallback')).toHaveCount(0);
  await expect(pc).not.toContainText('4 GB RAM');
  await expect(gamePage.locator('.detail-overview-main #player-fit, .detail-overview-main .fit-grid')).toContainText('Playing with friends');
  const story = gamePage.locator('.detail-overview-main .catalog-story');
  await expect(story.locator('ul').first()).toBeVisible();
  await expect(story.locator('details')).toHaveCount(0);
  await expect(story.locator('h3')).toHaveText('Teams');
  await expect(story.locator('ul:not(.game-features) li')).toHaveText(['Allies — Decoys', 'GDI — Walkers <sample>']);
  await gamePage.locator('.game-heading').scrollIntoViewIfNeeded();
  await expect(gameTimes).toContainText('23 h');
  await expect(gameTimes.locator('.pb-player-time strong')).toHaveText(['6h','4','Dec 25, 2026']);
  const estimates=gameTimes.locator('.pb-beat');
  await expect(estimates.locator('.pb-duration')).toBeHidden();
  await estimates.locator('summary').click();
  await expect(estimates.locator('.pb-duration')).toBeVisible();
  await expect(gameTimes).toContainText('333 player reports');
  await estimates.locator('summary').click();
  const facts=gamePage.locator('.pb-facts .pb-fact').first();
  await facts.locator('summary').click();
  await expect(facts.locator('.detail-sidebar-row').first()).toBeVisible();
  await facts.locator('summary').click();
  await gamePage.locator('.game-heading').scrollIntoViewIfNeeded();
  await expect(gamePage.locator('.detail-overview-sidebar > .detail-hero-inner #detail-actions')).toBeVisible();
  await expect(gamePage.locator('.play-desk .game-heading .desk-meta')).toBeVisible();
  expect(await shellBounds()).toEqual(homeBounds);
  await expect(gamePage.locator('.play-desk [data-tab="overview"]')).toHaveCSS('border-bottom-color','rgb(98, 214, 255)');
  if (process.env.PLAYBOUND_DESK_CAPTURE) await page.screenshot({path:path.join(os.tmpdir(),'pb-electron-game.png')});
  await expect(gamePage.locator('[data-tab="achievements"] svg')).toBeHidden();
  const more = gamePage.locator('.game-tab-more');
  const menu = gamePage.locator('.game-tab-menu');
  await more.click();
  await expect(menu).toBeVisible();
  const triggerBounds = await more.boundingBox(), menuBounds = await menu.boundingBox();
  expect(menuBounds.x).toBeLessThanOrEqual(triggerBounds.x + 1);
  expect(menuBounds.x + menuBounds.width).toBeGreaterThanOrEqual(triggerBounds.x + triggerBounds.width - 1);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await more.click();
  await menu.getByRole("button", {name:"Soundtrack"}).click();
  await expect(gamePage.locator(".detail-overview-sidebar .soundtrack")).toBeInViewport();
  await expect(gamePage.locator(".soundtrack")).toContainText("Fixture composer");
  await expect(gamePage.getByText("Why we picked it")).toHaveCount(0);
  await gamePage.locator(".game-heading").scrollIntoViewIfNeeded();
  await more.press("ArrowDown");
  await expect(menu.locator("button").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.locator("button").last()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  for (const [tab,body] of [['guides','Full guide <text>'],['discussion','Full topic text']]) {
    if(tab==='discussion') await gamePage.locator('.game-tab-more').click();
    await page.locator('#view-game-detail [data-tab="'+tab+'"]:visible').first().click();
    await expect(menu).toBeHidden();
    await expect(gamePage.locator('.detail-hero')).toBeHidden();
    await expect(gamePage.locator('.game-heading #detail-actions')).toBeVisible();
    const panel = page.locator('#detail-'+tab+'-sec');
    await panel.locator('summary').click();
    await expect(panel.locator('.community-body')).toBeVisible();
    await expect(panel.locator('.community-body')).toHaveText(body);
    if(tab==='guides')await expect(panel.locator('.community-body strong')).toHaveText('guide');
  }
  await gamePage.locator('[data-tab="overview"]').click();
  await expect(gamePage.locator('.detail-overview-sidebar > .detail-hero-inner #detail-actions')).toBeVisible();
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("get-mod-detail");
    ipcMain.handle("get-mod-detail", () => ({
      slug:"fixture-mod", title:"Fixture Mod", description:"A new map for the game.", baseGame:{slug:"smoke-fixture",title:"Fixture"},
      overview:{scope:"Checks Community with Fixture Mod.",editionSlug:"community",modSlugs:["fixture-mod"],
        listing:{levels:[{label:"Minimum",value:"8 GB RAM",inherited:false}]},
        soundtrack:{title:"Fixture",source:"Base game",soundtrack:{composers:["Fixture composer"],links:[]}}},
    }));
  });
  await page.evaluate(async () => (await import("./boot.js")).openModDetail("fixture-mod"));
  const mod = page.locator("#view-mod-detail");
  await expect(mod.locator(".game-specs")).toContainText("Mod fixture graphics");
  await expect(mod.locator(".game-specs")).toContainText("8 GB RAM");
  await expect(mod.locator(".soundtrack")).toContainText("Base game · Fixture");
  await mod.locator(".pb-story-links").getByText("Soundtrack").click();
  await expect(mod.locator(".soundtrack")).toBeInViewport();
  await expect(page.locator('[id$="-open-site"],[id^="btn-open-"][id$="web"],[data-home-web],#sidebar-link-playbound')).toHaveCount(0);
 } finally {if(app)await app.close(); fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
});
