const { _electron, expect, test } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

/** A tiny stand-in for the website: a pass page, its API, checkout and hosting returns. */
function site() {
  const seen = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    seen.push({ path: url.pathname, auth: req.headers.authorization || '' });
    if (url.pathname.startsWith('/api/')) return res.end(JSON.stringify({ signedIn: !!req.headers.authorization }));
    res.setHeader('content-type', 'text/html');
    res.end(`<title>Fixture ${url.pathname}</title><aside class="new-site-shell">Website menu</aside>
      <main class="shell-main"><h1>${url.pathname}</h1><p id="who"></p>
      <a id="returned" href="/hosting?checkout=returned">Finish hosting payment</a>
      <a id="login" href="/login?callbackUrl=%2Fmulti-pass%3Fseats%3D8%23pass">Sign in</a></main>
      <script>fetch('/api/multi-pass/me').then(r=>r.json()).then(d=>who.textContent=d.signedIn?'Signed in':'Signed out')</script>`);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, seen, base: 'http://localhost:' + server.address().port })));
}

test('Multi Pass and other web pages open inside the launcher', async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-smoke-'));
  const { server, seen, base } = await site();
  let application;
  try {
    const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_SITE: base };
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    application = await _electron.launch({ args, env });
    const page = await application.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    const inside = (selector, code) => page.locator(selector).evaluate((view, js) => view.executeJavaScript(js), code);

    await page.locator('#site-multi-pass').click();
    await expect(page.locator('#site-multi-pass')).toHaveClass(/active/);
    await expect(page.locator('#view-multi-pass .web-page-note')).toBeHidden();
    // Signed in as the launcher's account, without the website's own menu or any launcher bridge.
    await expect.poll(() => inside('#view-multi-pass webview', 'who.textContent')).toBe('Signed in');
    expect(await inside('#view-multi-pass webview', 'getComputedStyle(document.querySelector(".new-site-shell")).display')).toBe('none');
    expect(await inside('#view-multi-pass webview', 'typeof window.playbound + typeof window.require')).toBe('undefinedundefined');
    expect(seen.filter((r) => r.auth).every((r) => r.path.startsWith('/api/'))).toBe(true);
    const box = await page.locator('#view-multi-pass webview').boundingBox();
    expect(box.height).toBeGreaterThan(500);
    await page.screenshot(picture(testInfo.outputPath('multi-pass.png')));

    // Any other page covers the launcher and closes back to the same place.
    expect(await page.evaluate((url) => window.playbound.openExternal(url), base + '/standards')).toBe(true);
    await expect(page.locator('.web-panel strong')).toHaveText('Fixture /standards');
    await page.screenshot(picture(testInfo.outputPath('web-panel.png')));
    await page.locator('.web-panel [data-web="close"]').click();
    await expect(page.locator('.web-panel')).toHaveCount(0);
    await expect(page.locator('#view-multi-pass')).toHaveClass(/active/);

    // The website's pass link lands on the Multi Pass page, not in the panel.
    await page.locator('[data-view="deals"]').click();
    await page.evaluate((url) => window.playbound.openExternal(url), base + '/multi-pass');
    await expect(page.locator('#view-multi-pass')).toHaveClass(/active/);
    await expect(page.locator('.web-panel')).toHaveCount(0);

    // A hosting payment returns to My servers.
    await page.evaluate((url) => window.playbound.openExternal(url), base + '/checkout');
    await expect(page.locator('.web-panel strong')).toHaveText('Fixture /checkout');
    await inside('.web-panel webview', 'returned.click()');
    await expect(page.locator('.web-panel')).toHaveCount(0);
    await expect(page.locator('#view-my-servers')).toHaveClass(/active/);
    expect(seen.some((r) => r.path === '/hosting')).toBe(false);
  } finally {
    if (application) await application.close();
    server.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
