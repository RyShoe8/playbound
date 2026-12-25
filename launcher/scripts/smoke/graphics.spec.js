const { test, expect, _electron } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('graphics control explains the wrapper and saves both choices', async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-graphics-ui-'));
  const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_GRAPHICS: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  try {
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    app = await _electron.launch({ args, env });
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1000, height: 800 });
    await expect(page.getByRole('heading', { name: 'Welcome back, Smoke User' })).toBeVisible();
    await page.locator('#sidebar [data-view="games"]').click();
    await page.locator('#view-games .card-title-text').filter({ hasText: 'Smoke Fixture Game' }).first().click();
    const panel = page.locator('#detail-graphics');
    await expect(page.locator('#detail-tuning')).toContainText('Balanced');
    await expect(page.locator('#detail-tuning')).toContainText('Existing settings stay unchanged');
    await expect(panel.getByRole('link', { name: 'About dgVoodoo' })).toHaveAttribute('href', 'https://dege.freeweb.hu/dgVoodoo2/');
    await panel.getByRole('button', { name: 'Enable enhancement' }).click();
    await expect(panel.getByRole('status')).toContainText('Enabled.');
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot(picture(testInfo.outputPath('graphics-enabled.png')));
    await panel.getByRole('button', { name: 'Disable enhancement' }).click();
    await expect(panel.getByRole('status')).toContainText('Disabled.');
  } finally {
    if (app) await app.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
