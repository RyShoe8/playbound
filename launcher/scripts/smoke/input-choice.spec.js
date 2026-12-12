const { test, expect, _electron } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

for (const status of ['testing', 'ready', 'published']) test(`${status} documented controller support reaches the chooser through IPC`, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-input-choice-'));
  let app;
  try {
    const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_INPUT: status };
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    app = await _electron.launch({ args, env });
    const page = await app.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    // A compact launch card has no capability flags or schemes; the shared
    // launch entry must obtain those through the actual preload/IPC bridge.
    const launching = page.evaluate(async () => {
      const { maybeOfferPhoneControllerThenPlay } = await import('./phoneController.js');
      return maybeOfferPhoneControllerThenPlay({ gameSlug: 'smoke-fixture', title: 'Smoke Fixture Game', editionSlug: 'official' },
        opts => window.playbound.play('smoke-fixture', null, 'official', opts), 'smoke-fixture');
    });
    const chooser = page.locator('#phone-controller-overlay');
    await expect(chooser.getByRole('heading', { name: 'How do you want to play?' })).toBeVisible();
    await expect(chooser.locator('[data-choice="controller"]')).toBeVisible();
    await chooser.locator('[data-choice="controller"]').click();
    expect(await launching).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(root, 'input-choice.json')))).toEqual({ inputMode: 'controller' });
  } finally {
    if (app) await app.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
