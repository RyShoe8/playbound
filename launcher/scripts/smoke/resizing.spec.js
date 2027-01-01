const {test,expect,_electron} = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

for (const signedOut of [false,true]) {
  test(`launcher panels fit resized windows (${signedOut ? 'signed out' : 'signed in'})`,async ({},testInfo) => {
    test.setTimeout(120000);
    const root = fs.mkdtempSync(path.join(os.tmpdir(),'playbound-resize-'));
    let application;
    try {
      const env = {...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_SIGNED_OUT:signedOut ? '1' : '0'};
      delete env.ELECTRON_RUN_AS_NODE;
      const args = [path.join(__dirname,'entry.js')];
      if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
      application = await _electron.launch({args,env});
      const page = await application.firstWindow();
      await expect(page.locator('#site-account-name')).toHaveText(signedOut ? 'Sign in to PlayBound' : 'Smoke User');
      const settingsInMenu = await page.locator('.site-account-menu [data-view="settings"]').count() > 0;
      for (const width of [1440,1200,1024,900]) {
        await page.setViewportSize({width,height:600});
        for (const view of ['home','games','multiplayer','friends','events','deals','library','couch','settings']) {
          if (view==='settings' && !signedOut && settingsInMenu) await page.locator('#site-account').click();
          else {
            if (view==='settings' && settingsInMenu) await page.locator('.site-account-menu summary').click();
            await page.locator(`#sidebar [data-view="${view}"]:not([data-library-section])`).click();
            const summary=page.locator('.site-account-menu[open] summary');
            if(view==='settings' && await summary.isVisible()) await summary.click();
          }
          await expect(page.locator(`#view-${view}`)).toHaveClass(/active/);
          if (view === 'home') {
            const card = page.locator('#view-home .site-friend-view');
            await expect(card.locator('#home-friend-size')).toBeVisible();
            expect(await card.evaluate(el => el.offsetHeight), `Friend View at ${width}px`).toBeLessThan(260);
          }
          if (view === 'multiplayer') {
            await expect(page.locator('#view-multiplayer .server-table tbody tr')).toHaveCount(1);
            const bounds = await page.evaluate(() => {
              const server = document.querySelector('#view-multiplayer #mp-overview-servers-sec').getBoundingClientRect();
              const parties = document.querySelector('#view-multiplayer .site-multiplayer-main').getBoundingClientRect();
              const wrapper = document.querySelector('#view-multiplayer #servers-table-wrap');
              return {overlap:server.left < parties.right && parties.left < server.right && server.top < parties.bottom && parties.top < server.bottom,
                contained:wrapper.getBoundingClientRect().right <= server.right+1,
                scrollable:getComputedStyle(wrapper).overflowX === 'auto'};
            });
            expect(bounds,{width,view}).toEqual({overlap:false,contained:true,scrollable:true});
            expect(await page.locator('#view-multiplayer .server-table thead').evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(55);
            if (!signedOut) {
              await page.locator('#view-multiplayer #servers-table-wrap').scrollIntoViewIfNeeded();
              await page.screenshot(picture(testInfo.outputPath(`multiplayer-${width}.png`)));
            }
          }
          // This catches overflow inside the scrolling content, even when the
          // outer window clips it and document.scrollWidth looks correct.
          await expect.poll(() => page.locator('#content').evaluate(el => el.scrollWidth-el.clientWidth),{message:`${view} at ${width}px`}).toBeLessThanOrEqual(1);
        }
        for (const id of ['site-my-servers','site-developer']) {
          await page.locator(`#${id}`).click();
          await expect.poll(() => page.locator('#content').evaluate(el => el.scrollWidth-el.clientWidth),{message:`${id} at ${width}px`}).toBeLessThanOrEqual(1);
        }
        await page.locator('#sidebar [data-view="games"]').click();
        await page.locator('#view-games .card-title-text').filter({hasText:'Smoke Fixture Game'}).first().click();
        await expect(page.locator('#act-install')).toBeVisible();
        await expect.poll(() => page.locator('#content').evaluate(el => el.scrollWidth-el.clientWidth),{message:`game detail at ${width}px`}).toBeLessThanOrEqual(1);
      }
    } finally {
      if (application) await application.close();
      fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
    }
  });
}

test('Friend Size switches on drag, opens friends, and restores a full launcher', async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-friend-size-'));
  const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_FRIEND_VIEW: '1', PLAYBOUND_SMOKE_PICTURES: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  try {
    const args = [path.join(__dirname,'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    app = await _electron.launch({ args, env });
    const page = await app.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    const companionOpened = app.waitForEvent('window', { predicate: p => p !== page });
    await page.locator('#friend-size-toggle').click();
    const companion = await companionOpened;
    await expect(companion.locator('[data-tab="friends"]')).toHaveClass(/active/);
    const tab = companion.getByRole('button', { name: 'Control Center', exact: true });
    await tab.click();
    const hub = companion.getByRole('region', {name:'Control Center'});
    await expect(tab).toHaveAttribute('aria-current','page');
    await expect(companion.getByRole('dialog')).toHaveCount(0);
    await hub.locator("summary").filter({hasText:"Transfer controls"}).click();
    await expect(hub.getByRole('button',{name:'Pause',exact:true})).toBeVisible();
    const sections = hub.getByRole('group', { name: 'Visible sections' });
    await expect(sections).toBeHidden();
    await expect(hub.getByRole('button',{name:'Customize'})).toBeVisible();
    await companion.screenshot(picture(testInfo.outputPath('friend-control-center.png')));
    await hub.getByRole('button',{name:'Customize'}).click();
    await expect(hub.getByRole('button', {name:'Settings', exact:true})).toBeVisible();
    await expect(sections.getByRole('button', {name:'Preferences', exact:true})).toHaveCount(0);
    for (const name of ['Playing now', 'Downloads', 'Device', 'Achievements']) {
      const section = sections.getByRole('button', { name, exact: true });
      await expect(section).toBeVisible();
      await expect(section).toHaveAttribute('aria-pressed', 'true');
      expect(await section.evaluate(el => {
        const style = getComputedStyle(el);
        const luminance = rgb => rgb.match(/\d+/g).slice(0,3).reduce((sum, n, i) => {
          const c = Number(n) / 255;
          return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        }, 0);
        return el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight &&
          (luminance(style.color) + 0.05) / (luminance(style.backgroundColor) + 0.05) >= 4.5;
      })).toBe(true);
    }
    const downloads = sections.getByRole('button', { name: 'Downloads' });
    await downloads.click();
    await expect(downloads).toHaveAttribute('aria-pressed', 'false');
    await downloads.click();
    await hub.getByRole('button',{name:'Done'}).click();
    await expect(sections).toBeHidden();
    await companion.keyboard.press("F9");
    await expect(companion.locator('[data-tab="friends"]')).toHaveAttribute('aria-current','page');
    await expect(hub).toHaveCount(0);
    await companion.keyboard.press("F9");
    await expect(hub).toBeVisible();
    await expect(companion.getByRole('dialog')).toHaveCount(0);
    await companion.locator('[data-tab="game"]').click();
    await expect(hub).toHaveCount(0);
    await expect(companion.locator('[data-tab="game"]')).toHaveClass(/active/);
    const gamePicker = companion.locator('.premium-select[data-for="game-pick"]');
    const panel = companion.locator('.overlay');
    const closedHeight = await panel.evaluate(el => el.offsetHeight);
    await gamePicker.getByRole('button').click();
    const menu = gamePicker.getByRole('listbox');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('option')).toHaveCount(41);
    await expect.poll(() => panel.evaluate(el => el.offsetHeight)).toBeGreaterThan(closedHeight);
    const fits = () => menu.evaluate(el => {
      const box = el.getBoundingClientRect();
      const panelBody = el.closest('.body');
      const body = panelBody.getBoundingClientRect();
      return box.top >= body.top && box.bottom <= Math.min(body.bottom, window.innerHeight) + 1 &&
        box.right <= body.right + 1 && el.scrollHeight > el.clientHeight &&
        panelBody.scrollHeight <= panelBody.clientHeight + 1;
    });
    await expect.poll(fits).toBe(true);
    const original = await companion.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    await companion.setViewportSize({ width: original.width, height: 480 });
    await expect.poll(fits).toBe(true);
    await companion.screenshot(picture(testInfo.outputPath('open-picker.png')));
    await menu.getByRole('option').last().click();
    await companion.setViewportSize(original);
    await expect(gamePicker.getByRole('button')).toContainText('Picker game 39');
    await expect(menu).toBeHidden();
    await companion.locator('[data-tab="library"]').click();
    for (const [id, art] of [[0, 'arcade'], [1, 'alien']]) {
      const img = companion.locator(`[data-cover="picker-${id}"] img`);
      await expect(img).toBeVisible();
      await expect.poll(() => img.evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
      await expect(img).toHaveAttribute('src', `https://playbound.test/avatars/${art}.svg`);
    }
    await expect(companion.locator('[data-play="picker-0"]')).toBeVisible();
    await expect(companion.locator('[data-game-details="picker-1"]')).toBeVisible();
    await companion.screenshot(picture(testInfo.outputPath('friend-library.png')));
    const search=companion.locator('#library-search');
    await search.fill('game 1');
    await search.evaluate(el=>el.setSelectionRange(1,4));
    await companion.keyboard.press('F9');
    await expect(hub).toBeVisible();
    await companion.keyboard.press('F9');
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('game 1');
    expect(await search.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([1,4]);
    const press=await require('./controller-fixture').connectPad(companion);
    await page.evaluate(()=>window.playbound.experience('preferences',{swapPad:true}));
    await press(4,5);
    await expect(hub).toBeVisible();
    await press(0);
    await expect(hub).toHaveCount(0);
    await expect(search).toBeFocused();
    await page.evaluate(()=>window.playbound.experience('preferences',{swapPad:false}));
    await expect(companion.locator('#pick-library img')).toHaveCount(1);
    await expect.poll(() => companion.locator('#pick-library img').evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
    await companion.locator('[data-tab="friends"]').click();

    // The same panel as the website's homepage, working inside Friend View.
    const primary = await app.browserWindow(page);
    const secondary = await app.browserWindow(companion);
    // V8 can collect an inspector promise during a window resize. Retry only
    // a read that failed at the inspector layer. Never replay input events.
    const readWindow = async (handle, read) => {
      try {
        return await handle.evaluate(read);
      } catch (err) {
        if (!String(err.message).includes("Resulting promise was garbage collected")) throw err;
        return handle.evaluate(read);
      }
    };
    const mainWindow = read => readWindow(primary, read);
    const friendView = () => readWindow(secondary, win => win.isVisible());
    const narrow = drag => primary.evaluate((win, dragging) => new Promise((resolve, reject) => {
      setImmediate(() => {
        try {
          if (dragging) win.emit('will-resize');
          win.setSize(420, 700);
          resolve();
        } catch (err) { reject(err); }
      });
    }), drag);
    await expect(companion.getByRole('button', { name: 'Free to Play Now' })).toBeVisible();
    await expect(companion.locator('.pt-chip', { hasText: 'Smoke Friend' })).toBeVisible();
    await companion.getByRole('button', { name: 'Invite', exact: true }).click();
    await expect(companion.getByRole('status')).toHaveText('Invitation sent to Public Player.');
    await companion.getByRole('button', { name: 'Free to Play Now' }).click();
    await expect(companion.getByRole('status')).toContainText("You're available for two hours.");
    await companion.getByRole('button', { name: 'Edit' }).click();
    await companion.getByRole('button', { name: 'Save preferences' }).click();
    await expect(companion.getByRole('status')).toHaveText('Preferences saved.');
    // Other tabs must not lose what the panel is showing.
    await companion.locator('[data-tab="game"]').click();
    await companion.locator('[data-tab="friends"]').click();
    await expect(companion.getByRole('status')).toHaveText('Preferences saved.');

    // Friend View hides the big launcher, and its button brings it back.
    await expect.poll(() => mainWindow(main => main.isVisible())).toBe(false);
    await companion.getByRole('button', { name: /Full launcher/ }).click();
    await expect.poll(() => mainWindow(main => main.isVisible())).toBe(true);
    await expect.poll(() => friendView()).toBe(false);

    // The home sidebar has the same panel.
    await page.locator('#sidebar [data-view="home"]').click();
    await expect(page.locator('#home-availability').getByRole('button', { name: 'Free to Play Now' })).toBeVisible();

    // Dragging narrow waits for the mouse to be released, then swaps windows and restores the size.
    const fullBounds = await mainWindow(main => main.getBounds());
    await narrow(true);
    await page.waitForTimeout(300);
    expect(await mainWindow(main => main.isVisible())).toBe(true);
    await primary.evaluate(main => { main.emit('resized'); });
    await expect.poll(() => mainWindow(main => main.isVisible())).toBe(false);
    await expect.poll(() => friendView()).toBe(true);
    await expect(companion.locator('[data-tab="friends"]')).toHaveClass(/active/);
    await companion.getByRole('button', { name: /Full launcher/ }).click();
    await expect.poll(() => mainWindow(main => main.isVisible())).toBe(true);
    expect((await mainWindow(main => main.getBounds())).width).toBe(fullBounds.width);

    // A resize that is not a drag, such as a snap, still switches.
    await narrow(false);
    await expect.poll(() => mainWindow(main => main.isVisible())).toBe(false);
  } finally {
    if (app) await app.close();
    fs.rmSync(root,{ recursive:true, force:true, maxRetries:5 });
  }
});
