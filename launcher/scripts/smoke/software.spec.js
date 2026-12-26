// Settings › This PC and Help: bundled software controls and Discord.
const { test, expect, _electron } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('This PC lists bundled software and Help connects Discord', async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-smoke-'));
  const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_SOFTWARE: '1', PLAYBOUND_REDESIGN: '1', PLAYBOUND_PREVIEW: '' };
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  try {
    app = await _electron.launch({ args: [path.join(__dirname, 'entry.js')], env });
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    await page.evaluate(async () => (await import('./shared.js')).api.navigateTo('settings', { section: 'device' }));
    const settings = page.locator('#view-settings');
    await expect(settings.locator('.hw-specs')).toContainText('GeForce GTX 1650');
    const item = id => settings.locator(`[data-software-item="${id}"]`);
    await expect(item('dosbox')).toContainText('Installed');
    await expect(item('steamcmd')).toContainText('Not installed');
    await expect(item('dotnet').getByRole('button', { name: /Uninstall/ })).toHaveCount(0);

    await settings.getByRole('button', { name: 'Check everything' }).click();
    await expect(item('java').getByRole('status')).toContainText('Java 17 started normally');
    await expect(item('vigem').getByRole('status')).toContainText('did not answer');
    await expect(item('dgvoodoo').getByRole('status')).toContainText('in place');
    await expect(settings.getByRole('button', { name: 'Check everything' })).toBeEnabled();
    const shot = async name => {
      const view = await settings.elementHandle();
      await page.evaluate(() => document.querySelector('#toast, .toast')?.remove());
      await page.setViewportSize({ width: 1280, height: await view.evaluate(el => Math.min(2400, el.scrollHeight + 160)) });
      await page.screenshot(picture(testInfo.outputPath(name)));
      await page.setViewportSize({ width: 1280, height: 800 });
    };
    await shot('this-pc.png');

    await item('dosbox').getByRole('button', { name: 'Uninstall: DOSBox Staging' }).click();
    await expect(item('dosbox').getByRole('button', { name: /Uninstall/ })).toBeDisabled();
    await expect(item('dosbox')).toContainText('Not installed');
    await item('dosbox').getByRole('button', { name: 'Install: DOSBox Staging' }).click();
    await expect(item('dosbox').getByRole('button', { name: 'Reinstall: DOSBox Staging' })).toBeEnabled();

    await page.setViewportSize({ width: 900, height: 700 });
    expect(await settings.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot(picture(testInfo.outputPath('this-pc-narrow.png')));

    await page.setViewportSize({ width: 1280, height: 800 });
    await settings.getByRole('navigation', { name: 'Settings sections' }).getByText('Help').click();
    await expect(settings.getByText('Open Source Components')).toHaveCount(0);
    await expect(settings.getByText('Not connected yet.')).toBeVisible();
    await expect(settings.getByRole('button', { name: 'Connect Discord' })).toBeEnabled();
    await expect(settings.getByRole('button', { name: 'Join our server' })).toBeVisible();
    const pings = settings.getByLabel(/Message me on Discord/);
    const profile = settings.getByLabel(/on my Discord profile/);
    await expect(pings).toBeHidden();
    await expect(profile).toBeChecked();
    await profile.uncheck();
    await expect.poll(async () => (await page.evaluate(() => window.playbound.getSettings())).discordProfile).toBe(false);
    await settings.getByRole('button', { name: 'Connect Discord' }).click();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(settings.getByText('Connected as smoke.')).toBeVisible();
    await expect(pings).not.toBeChecked();
    // click, not check: the first try is refused and the box goes back.
    await pings.click();
    await expect(settings.getByText('Join the PlayBound Discord first.')).toBeVisible();
    await expect(pings).not.toBeChecked();
    await pings.click();
    await expect(settings.getByText('Check Discord for a message from PlayBound.')).toBeVisible();
    await expect(pings).toBeChecked();
    await page.screenshot(picture(testInfo.outputPath('help.png')));
  } finally {
    if (app) await app.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
