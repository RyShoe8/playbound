const { test, expect, _electron } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('signed-out launcher keeps discovery usable and exposes account entry', async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-smoke-'));
  let application;
  try {
    const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_SMOKE_SIGNED_OUT:'1'};
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    application = await _electron.launch({args,env});
    const page = await application.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Sign in to PlayBound');
    await expect(page.locator('#home-editions-grid')).toContainText('Could not load this section');
    // Hold any automatic retry in flight until the player clicks. This keeps
    // the recovery button on screen even on a slow release-build machine.
    fs.writeFileSync(path.join(root, 'hold-home-feed'), '1');
    await page.locator('#home-editions-grid').getByRole('button',{name:'Try again'}).click();
    fs.writeFileSync(path.join(root, 'home-feed-ready'), '1');
    await expect(page.locator('#home-editions-grid')).toContainText('Fixture Edition');
    await expect(page.locator('#home-mods-grid')).toContainText('Fixture Mod');
    await expect(page.locator('#home-availability').getByRole('button',{name:'Sign in to share availability',exact:true})).toBeVisible();
    await page.locator('[data-view="games"]').click();
    await expect(page.locator('#games-grid .card-title-text').filter({hasText:'Smoke Fixture Game'})).toBeVisible();
    await page.locator('#view-games .card-title-text').filter({hasText:'Smoke Fixture Game'}).first().click();
    await expect(page.locator('.game-media-stage')).toBeVisible();
    // A local audio track in a video element exercises real Chromium playback offline.
    const trailer = await page.evaluateHandle(async () => {
      const video = document.createElement('video');
      document.querySelector('.game-media-stage').append(video);
      const sampleRate = 8000;
      const pcm = new Uint8Array(44 + sampleRate * 2);
      const view = new DataView(pcm.buffer);
      for (const [offset, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
        pcm.set(new TextEncoder().encode(text), offset);
      }
      for (const [offset, value] of [[4, pcm.length - 8], [16, 16], [24, sampleRate], [28, sampleRate * 2], [40, pcm.length - 44]]) view.setUint32(offset, value, true);
      for (const [offset, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(offset, value, true);
      video.src = URL.createObjectURL(new Blob([pcm], {type:'audio/wav'}));
      video.loop = true;
      await video.play();
      return video;
    });
    expect(await trailer.evaluate(video => video.paused)).toBe(false);
    await page.locator('[data-view="deals"]').click();
    expect(await trailer.evaluate(video => video.paused && !video.isConnected && !video.hasAttribute('src'))).toBe(true);
    await trailer.dispose();
    await expect(page.locator('#deals-status')).toContainText('Could not reach PlayBound');
    await page.getByRole('button',{name:'Refresh deals',exact:true}).click();
    await expect(page.locator('#deals-discount-grid')).toContainText('Fixture Deal');
    if (await page.locator('html[data-pb~="catalog"]').count()) {
      await page.locator('#deals-genre-chips .premium-select-btn').click();
      await page.locator('.premium-select-item:visible').filter({hasText:'Strategy'}).click();
      await expect(page.locator('#deals-genre-chips select')).toHaveValue('strategy');
    } else {
      await page.locator('#deals-genre-chips').getByRole('button', {name:'Strategy',exact:true}).click();
      await expect(page.locator('#deals-genre-chips [data-genre="strategy"]')).toHaveClass(/active/);
    }
    await expect(page.locator('#deals-discount-grid')).toContainText('Fixture Deal');
    await page.locator('#sidebar .site-wordmark').click();
    await expect(page.getByRole('heading',{name:'Good to see you, Commander'})).toBeVisible();
    await page.screenshot(picture(testInfo.outputPath('signed-out-home.png')));
    await page.setViewportSize({width:900,height:700});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator('#site-account')).toBeVisible();
    await page.screenshot(picture(testInfo.outputPath('compact-home.png')));
  } finally {
    if (application) await application.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
});

test('real launcher boots, navigates, and installs/removes a mock game', async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-smoke-'));
  const errors = [];
  let application;
  try {
    const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root };
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    // Ubuntu CI's AppArmor profile prevents Electron's unprivileged sandbox.
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    application = await _electron.launch({ args, env });
    const log = [];
    application.process().stderr.on('data', data => log.push(data.toString()));
    application.on('window', page => page.on('pageerror', error => errors.push(error.message)));
    const page = await application.firstWindow();
    page.on('console', msg => log.push(`[renderer ${msg.type()}] ${msg.text()}\n`));
    page.on('pageerror', error => errors.push(error.message));
    await application.context().tracing.start({ screenshots: true, snapshots: true });
    try {
      await expect(page.locator('[data-view="home"]')).toHaveClass(/active/);
      await expect(page.getByRole('heading', { name: 'Welcome back, Smoke User' })).toBeVisible();
      await expect(page.locator('#home-next-night .site-night-title')).toHaveText('Fixture Cup');
      await expect(page.locator('#home-next-night .site-night-game')).toHaveText('Smoke Fixture Game');
      await expect(page.locator('#home-next-night .site-night-details')).toHaveText('View details →');
      await expect(page.locator('#home-next-night .site-night-footer')).toContainText('2 going / 8');
      await expect(page.locator('#home-next-night .site-night-description')).toContainText('Bring your friends');
      // Startup can refresh the home feed between layout and screenshot capture.
      // Freeze decorative motion for the image, keeping all card assertions.
      const macRunner = process.platform === "darwin" && process.env.GITHUB_ACTIONS;
      await expect(async () => {
        const card = page.locator('#home-next-night .site-night-card');
        await expect(card).toContainText('Fixture Cup', {timeout: 2000});
        await card.screenshot({path:testInfo.outputPath('home-game-night.png'),animations: "disabled",timeout: macRunner ? 15000 : 3000});
      }).toPass({timeout: macRunner ? 30000 : 10000});
      await expect(page.locator('#home-mods-grid')).toContainText('For Smoke Fixture Game');
      await expect(page.locator('.site-wordmark small')).toHaveText('Discover. Play. Connect.');
      await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
      expect(await page.locator('#sidebar').evaluate(element => Math.round(element.getBoundingClientRect().width))).toBe(206);
      await page.screenshot(picture(testInfo.outputPath('home-layout.png')));
      await expect(page.locator('.card-title-text').filter({ hasText: 'Smoke Fixture Game' }).first()).toBeVisible();
      await expect(page.getByRole('heading',{name:'Most Popular',exact:true})).toBeVisible();
      await require('./openFriends')(page);
      await expect(page.locator('#friends-content-area')).toBeVisible();
      await expect(page.getByRole('button', { name: '+ Add friends', exact: true })).toBeVisible();
      await page.screenshot(picture(testInfo.outputPath('friends-layout.png')));
      await page.locator('[data-view="events"]').click();
      await expect(page.getByRole('heading', {name:'Events', exact:true})).toBeVisible();
      await expect(page.locator('.site-event-row')).toContainText('Fixture Cup');
      await page.getByRole('button', {name:'Tournaments',exact:true}).click();
      await expect(page.locator('[data-event-filter="party"],[data-event-filter="game_night"]')).toHaveCount(0);
      await expect(page.locator('.site-event-row')).toContainText('Fixture Cup');
      await page.screenshot(picture(testInfo.outputPath('events-layout.png')));
      await page.locator('[data-view="multiplayer"]').click();
      await expect(page.getByRole('heading',{name:await page.locator('html[data-pb~="party"]').count()?"Play together":"Multiplayer",exact:true})).toBeVisible();
      await expect(page.locator('#mp-hub-stat-grid')).toBeVisible();
      expect(await page.locator('.mp-hub-container').evaluate(element => element.getBoundingClientRect().width > element.parentElement.clientWidth - 80)).toBe(true);
      await page.screenshot(picture(testInfo.outputPath('multiplayer-layout.png')));
      // Replacing the filtered picker must keep the selection, count and removal actions in sync.
      await page.locator('#mp-btn-ltp').click();
      const drawer = page.locator('#mp-ltp-drawer');
      await drawer.locator('[data-slug="fixture-one"]').click();
      await drawer.locator('#mp-ltp-search-input').fill('Two');
      await drawer.locator('[data-slug="fixture-two"]').click();
      await expect(drawer.locator('.mp-ltp-selected-label')).toHaveText('Selected (2):');
      await drawer.getByRole('button', { name: 'Remove Fixture One' }).click();
      await expect(drawer.locator('.mp-ltp-selected-label')).toHaveText('Selected (1):');
      await drawer.locator('#mp-ltp-picker-grid [data-slug="fixture-two"]').click();
      await expect(drawer.locator('.mp-ltp-empty-hint')).toBeVisible();
      await drawer.locator('#mp-close-ltp-drawer').click();
      // Same items and order as the website's NewSiteShell, without Administration.
      await expect(page.locator('.site-workspace > .nav-btn')).toHaveText(['Multi Pass','My Servers','Devices','Developer Tools']);
      await expect(page.locator('#site-feedback')).toHaveText('Feedback');
      await expect(page.locator('.pb-play-navigation [data-play-view="pass"]')).toHaveCount(0);
      await expect(page.locator('#site-multi-pass')).toBeVisible();
      await page.locator('#site-my-servers').click();
      await expect(page.getByRole('heading',{name:'My Servers',exact:true})).toBeVisible();
      await expect(page.getByText('No saved servers yet.',{exact:true})).toBeVisible();
      await page.locator('#site-developer').click();
      await expect(page.getByRole('heading',{name:'Developer Dashboard',exact:true})).toBeVisible();
      await expect(page.getByRole('heading',{name:'Your Games',exact:true})).toBeVisible();
      await page.locator('[data-view="deals"]').click();
      await expect(page.locator('#deals-discount-grid')).toContainText('Fixture Deal');
      await expect(page.getByRole('button',{name:'Refresh deals',exact:true})).toBeVisible();
      await page.locator('[data-view="games"]').click();
      await page.screenshot(picture(testInfo.outputPath('games-layout.png')));
      await page.locator('#view-games .card-title-text').filter({ hasText: 'Smoke Fixture Game' }).first().click();
      await expect(page.locator('#act-install')).toBeVisible();
      await expect(page.locator('.game-media-stage')).toBeVisible();
      // Exercise the gallery with local-only artwork; no game download or remote media.
      await page.evaluate(async () => {
        const {mountHeroMedia} = await import('./heroMedia.js');
        const container = document.querySelector('#view-game-detail');
        container.querySelector('.game-media').remove();
        mountHeroMedia(container, {title:'Fixture', screenshots:[
          'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"/>',
          'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"/>',
        ]}, () => ({}), () => false);
      });
      // Measured in the page, because a small window scrolls to reach the thumbnail.
      const installPosition = () => page.locator('#act-install').evaluate(button => {
        const {x, y} = button.getBoundingClientRect();
        return {x, y: y + document.querySelector('#content').scrollTop};
      });
      const before = await installPosition();
      await page.getByRole('button',{name:'Screenshot 2',exact:true}).click();
      const after = await installPosition();
      // Adding fractional scrollTop to a viewport coordinate can introduce
      // floating-point noise. Still fail if the button moves by 0.005 CSS px.
      expect(after.y).toBeCloseTo(before.y, 2);
      expect(after.x).toBe(before.x);
      await page.screenshot(picture(testInfo.outputPath('game-detail-layout.png')));
      // A trailer starts by itself without sound, and stops when another item is chosen.
      await page.evaluate(async () => {
        const {mountHeroMedia} = await import('./heroMedia.js');
        const container = document.querySelector('#view-game-detail');
        container.querySelector('.game-media').remove();
        const rate = 8000, pcm = new Uint8Array(44 + rate * 8), view = new DataView(pcm.buffer);
        for (const [offset, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) pcm.set(new TextEncoder().encode(text), offset);
        for (const [offset, value] of [[4, pcm.length - 8], [16, 16], [24, rate], [28, rate * 2], [40, pcm.length - 44]]) view.setUint32(offset, value, true);
        for (const [offset, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(offset, value, true);
        mountHeroMedia(container, {title:'Fixture', videos:[URL.createObjectURL(new Blob([pcm], {type:'audio/wav'})), 'data:video/mp4,broken'], screenshots:[
          'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"/>',
        ]}, src => ({kind:'direct', src}), () => true);
      });
      const media = page.locator('.game-media');
      await expect.poll(() => media.locator('video').evaluate(video => !video.paused && video.muted && video.loop && video.currentTime > 0)).toBe(true);
      await media.getByRole('button',{name:'Turn video sound on',exact:true}).click();
      expect(await media.locator('video').evaluate(video => video.muted)).toBe(false);
      await media.getByRole('button',{name:'Next media',exact:true}).click();
      await expect(media.getByRole('alert')).toContainText('could not be played');
      await media.getByRole('button',{name:'Screenshot 1',exact:true}).click();
      await expect(media.locator('.game-media-count')).toHaveText('Screenshot 1 / 1');
      await page.locator('#act-install').click();
      await expect(page.locator('#act-play')).toBeVisible();
      const gameDir = path.join(root, 'games', 'smoke-fixture');
      const record = () => JSON.parse(fs.readFileSync(path.join(root, 'installed.json'), 'utf8'))['smoke-fixture'];
      expect(fs.existsSync(path.join(gameDir, 'SmokeFixture.exe'))).toBe(true);
      expect(record()).toBeTruthy();
      // The real uninstall: the folder and the library record must both be gone.
      await page.locator('#act-manage').click();
      const manager = page.getByRole('region',{name:'Manage game'});
      await expect(manager.getByRole('heading',{name:'Smoke Fixture Game'})).toBeVisible();
      await expect(manager.getByText('Store startup')).toBeVisible();
      await expect(manager.locator('#act-uninstall')).toBeHidden();
      await page.screenshot(picture(testInfo.outputPath('manage.png')));
      await manager.getByText('Saves & cloud storage',{exact:true}).click();
      await expect(manager.locator('.library-saves-panel')).toBeVisible();
      await manager.getByText('Uninstall from this device').click();
      await page.locator('#act-uninstall').click();
      // Uninstall asks in PlayBound's own prompt, not a native dialog.
      const prompt = page.locator('.pb-prompt-overlay');
      await expect(prompt.getByRole('heading', { name: /^Uninstall / })).toBeVisible();
      await page.screenshot(picture(testInfo.outputPath('uninstall-prompt.png')));
      await prompt.getByRole('button', { name: 'Uninstall', exact: true }).click();
      await expect(page.locator('#act-install')).toBeVisible();
      await expect.poll(() => fs.existsSync(gameDir), { timeout: 15000 }).toBe(false);
      expect(record()).toBeUndefined();
      expect(errors).toEqual([]);
      expect(fs.existsSync(path.join(root, 'runtime-errors.log'))).toBe(false);
      expect(fs.existsSync(path.join(root, 'last-crash.json'))).toBe(false);
    } finally {
      log.push(JSON.stringify(await page.evaluate(async () => {
        const { state, views } = await import('./shared.js');
        return { view: state.currentView, catalog: state.catalogCache, home: views.home?.outerHTML, context: state.deepLinkCtx };
      })));
      fs.writeFileSync(testInfo.outputPath('electron.log'), log.join('') + '\nErrors: ' + JSON.stringify(errors));
      await testInfo.attach('renderer-errors', { body: JSON.stringify(errors), contentType: 'application/json' });
      await page.screenshot(picture(testInfo.outputPath('launcher.png')));
      await application.context().tracing.stop({ path: testInfo.outputPath('trace.zip') });
      await testInfo.attach('electron-stderr', { body: log.join(''), contentType: 'text/plain' });
    }
  } finally {
    if (application) await application.close();
    // Only remove the directory this test created, after Electron releases it.
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
