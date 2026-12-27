const { _electron, expect, test } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

/** Stand-ins for the website's sign-in pages and for a store. */
function site() {
  const seen = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    seen.push(url.pathname + url.search);
    const json = (body) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
    if (url.pathname === '/api/library/token/exchange') return json({ token: 'fresh-token' });
    if (url.pathname === '/api/library/token') return json({ connected: true, valid: true, userId: 'smoke-user', username: 'Smoke User' });
    if (url.pathname === '/me') return json({ signedIn: /shop=1/.test(req.headers.cookie || '') });
    if (url.pathname.startsWith('/api/')) return json({});
    res.setHeader('content-type', 'text/html');
    if (url.pathname === '/finish') res.setHeader('set-cookie', 'session=site; HttpOnly; Path=/');
    if (url.pathname === '/shop/in') res.setHeader('set-cookie', 'shop=1; HttpOnly; Path=/');
    // /profile is built on the server, which knows only the session cookie.
    if (url.pathname === '/profile' && !/session=site/.test(req.headers.cookie || '')) {
      res.writeHead(307, { location: '/login?callbackUrl=%2Fprofile' });
      return res.end();
    }
    res.end(`<title>Fixture ${url.pathname}</title><h1>${url.pathname}</h1>
      <a id="google" href="https://accounts.google.com/o/oauth2/v2/auth">Google</a>
      <a id="finish" href="/finish">Sign in</a><a id="shop" href="/shop/in">Sign in to the shop</a>
      ${url.pathname === '/finish' ? '<script>setTimeout(()=>location.assign("playbound://link?code=0123456789abcdef"),300)</script>' : ''}`);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, seen, base: 'http://localhost:' + server.address().port })));
}

test('signing in and importing owned games stay inside the launcher', async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-smoke-'));
  const { server, seen, base } = await site();
  let application;
  try {
    const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_SITE: base, PLAYBOUND_SMOKE_SIGN_IN: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    application = await _electron.launch({ args, env });
    const page = await application.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');

    // A page that needs the account asks for it once, in the launcher, then comes back.
    await page.evaluate((url) => window.playbound.openExternal(url), base + '/profile');
    // The page's own panel counts as a window for a moment too, so pick by address.
    let window;
    await expect.poll(() => {
      window = application.windows().find((each) => each !== page && !each.isClosed() && each.url().includes('/login'));
      return Boolean(window);
    }).toBe(true);
    await expect(window.locator('h1')).toHaveText('/login');
    await expect(page.locator('.web-panel')).toHaveCount(0);

    // Google can't run in here. The window stays, with the emailed code on offer.
    await window.locator('#google').click();
    await expect.poll(() => window.url()).toContain('google=browser');

    const closed = window.waitForEvent('close');
    await window.locator('#finish').click();
    await closed;
    await expect(page.locator('.web-panel strong')).toHaveText('Fixture /profile');
    // services/settings.js saves the token encrypted as launcherTokenEnc where the system can (Windows, macOS).
    const saved = JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8'));
    expect(saved.launcherTokenEnc || saved.launcherToken).toBeTruthy();
    expect(seen.filter((at) => at.startsWith('/api/library/token/exchange'))).toHaveLength(1);
    await page.locator('.web-panel [data-web="close"]').click();

    // Installed games never offer or start a store login, even during a scan.
    await application.evaluate(({ ipcMain }) => {
      globalThis.storeCalls = [];
      globalThis.scanCalls = 0;
      ipcMain.removeHandler('scan-library-candidates');
      ipcMain.handle('scan-library-candidates', () => new Promise(resolve => {
        globalThis.scanCalls++;
        globalThis.finishScan = () => resolve({ games: [] });
      }));
      ipcMain.removeHandler('import-owned-store');
      ipcMain.handle('import-owned-store', (_event, store, interactive) => {
        globalThis.storeCalls.push([store, interactive]);
        if (interactive) return { status: 'canceled' };
        if (globalThis.storeCalls.length === 1) return { status: 'private' };
        return { status: 'imported', count: 312, account: '0001' };
      });
    });
    await page.locator('[data-view="library"]').first().click();
    await page.locator('.pb-add-menu summary').click();
    await page.locator('.pb-add-menu').getByRole('button', { name: 'Import your games' }).click();
    const panel = page.locator('#library-add-panel');
    await expect(panel.getByRole('progressbar')).toBeVisible();
    await expect(panel.locator('.pb-store-imports')).toHaveCount(0);
    await panel.getByRole('button', { name: 'Close' }).click();
    await page.locator('.pb-add-menu summary').click();
    await page.locator('.pb-add-menu').getByRole('button', { name: 'Import your games' }).click();
    await expect(panel.getByRole('progressbar')).toBeVisible();
    await application.evaluate(() => globalThis.finishScan());
    await expect(panel.locator('#library-scan-block')).toBeVisible();
    await expect(panel.locator('.pb-store-imports')).toHaveCount(0);
    expect(await application.evaluate(() => globalThis.scanCalls)).toBe(1);
    expect(await application.evaluate(() => globalThis.storeCalls)).toEqual([]);
    await panel.getByRole('button', {name:'Store accounts'}).click();
    const imports = page.locator('#library-owned .pb-store-imports');
    await expect(imports).toBeVisible();
    await expect(panel).toBeHidden();
    const steam = imports.getByRole('button', { name: 'Import games from Steam' });
    await expect(steam).toBeEnabled();
    await page.screenshot(picture(testInfo.outputPath('import-screen.png')));
    await imports.locator('.premium-select-btn').click();
    await page.getByRole('option', { name: 'Epic Games' }).click();
    await expect(imports.getByRole('button', {name: 'Sign in to Epic Games'})).toBeEnabled();
    await imports.locator('.premium-select-btn').click();
    await page.getByRole('option', { name: 'Steam', exact: true }).click();
    await steam.click();
    await expect(imports.getByRole('status')).toContainText('game list isn’t public');
    await expect(imports.getByRole('button', { name: 'Sign in to Steam' })).toBeHidden();
    expect(await application.evaluate(() => globalThis.storeCalls)).toEqual([['steam', false]]);
    await imports.getByText('Other Steam import options').click();
    await imports.getByRole('button', {name:'Sign in to Steam'}).click();
    await expect(imports.getByRole('status')).toContainText('Import canceled');
    await steam.click();
    await expect(imports.getByRole('status')).toContainText('312 games imported from Steam (account ending 0001)');
    expect(await application.evaluate(() => globalThis.storeCalls)).toEqual([['steam', false], ['steam', true], ['steam', false]]);
    await page.getByRole('button', {name:'View imported games'}).click();
    await expect(page.locator('#library-section-name')).toHaveText('Owned');

    // The real store window: waits for sign-in, reads with that session, then forgets it.
    await application.evaluate(({ BrowserWindow, session }, home) => {
      const signIn = globalThis.createStoreSignIn({ BrowserWindow, session, getWindow: () => null, pollMs: 100, permit: (_store, url) => url.startsWith(home),
        stores: { shop: { name: 'Shop', start: home + '/shop', read: async (get) => (await (await get(home + '/me', { credentials: 'include' })).json()).signedIn ? { games: [{ id: '1' }] } : null } } });
      globalThis.shop = () => (globalThis.library = signIn('shop').then((r) => r.games.length, (e) => e.code));
    }, base);
    for (const act of ['in', 'close', 'in']) {
      const shopOpened = application.waitForEvent('window');
      await application.evaluate(() => { void globalThis.shop(); });
      const shop = await shopOpened;
      // A new window starts signed out, so nothing was kept from the last one.
      await expect(shop.locator('h1')).toHaveText('/shop');
      await (act === 'in' ? shop.locator('#shop').click() : shop.close());
      expect(await application.evaluate(() => globalThis.library)).toBe(act === 'in' ? 1 : 'STORE_SIGN_IN_CANCELED');
    }
  } finally {
    if (application) await application.close();
    server.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
