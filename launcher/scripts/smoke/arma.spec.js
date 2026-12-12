const { test, expect, _electron } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('ARMA party picker uses the shared dropdown and a missing mod does not reinstall the owned game', async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-arma-smoke-'));
  let application;
  try {
    const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_ARMA: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    application = await _electron.launch({ args, env });
    const pathsFile = path.join(root, 'arma-install-paths.json');
    await expect.poll(() => {
      const errorsFile = path.join(root, 'runtime-errors.log');
      if (fs.existsSync(errorsFile)) throw new Error(fs.readFileSync(errorsFile, 'utf8'));
      return fs.existsSync(pathsFile);
    }).toBe(true);
    const installPaths = JSON.parse(fs.readFileSync(pathsFile, 'utf8'));
    expect(installPaths.supported).toBe(process.platform !== 'darwin');
    if (installPaths.supported) {
      expect(installPaths.target).toBe(installPaths.official);
      expect(installPaths.ready).toBe(true);
    }
    const page = await application.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // Wait for bootstrap's initial navigation before issuing another route.
    // The install-path fixture is written before the renderer has finished booting.
    await expect(page.getByRole('heading', { name: 'Good to see you, Smoke User.' })).toBeVisible();
    await page.locator('[data-view="friends"]').click();
    const picker = page.locator('.premium-select[data-for="party-cwr-content-select"]');
    await expect(picker.locator('.premium-select-btn')).toHaveText(/Remastered — base game/);
    await picker.locator('.premium-select-btn').click();
    await picker.getByRole('option', { name: 'FDFMOD', exact: true }).click();
    await expect(picker.locator('.premium-select-btn')).toHaveText('FDFMOD');
    await picker.locator('.premium-select-btn').click();
    await picker.getByRole('option', { name: 'MFCTI', exact: true }).click();
    await expect(picker.locator('.premium-select-btn')).toHaveText('MFCTI');
    await expect(picker.locator('.premium-select-btn')).toBeInViewport();
    await expect(picker.locator('.premium-select-btn')).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath('arma-party.png') });
    await page.setViewportSize({ width: 500, height: 800 });
    await picker.locator('.premium-select-btn').scrollIntoViewIfNeeded();
    await expect(picker.locator('.premium-select-btn')).toBeInViewport();
    expect(await picker.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= window.innerWidth;
    })).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('arma-party-narrow.png') });

    await page.evaluate(async () => {
      const { api } = await import('./shared.js');
      await import('./views/deep-link.js');
      api.renderDeepLinkView({ action: 'install', slug: 'arma-cold-war-assault-remastered',
        editionSlug: 'official', modSlugs: ['arma-cwr-mfcti'], baseInstalled: true,
        entry: { title: 'ARMA Remastered' }, installChecked: true });
    });
    const actions = () => fs.readFileSync(path.join(root, 'arma-actions.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    await expect.poll(actions).toContainEqual({ action: 'install-mod', slug: 'arma-cwr-mfcti' });
    expect(actions()).toEqual([
      { action: 'content', key: 'fdfmod' }, { action: 'content', key: 'arma-cwr-mfcti' },
      { action: 'install-mod', slug: 'arma-cwr-mfcti' },
    ]);
    expect(errors).toEqual([]);
    expect(fs.existsSync(path.join(root, 'runtime-errors.log'))).toBe(false);
  } finally {
    if (application) await application.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('guest updates a mismatched mod and the party panel rechecks the reported version', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-party-version-'));
  let application;
  try {
    const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_SMOKE_ARMA:'1', PLAYBOUND_SMOKE_VERSION_GAP:'1'};
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    application = await _electron.launch({args, env});
    const page = await application.firstWindow();
    await expect(page.getByRole('heading', {name:'Good to see you, Smoke User.'})).toBeVisible();
    await page.locator('[data-view="friends"]').click();
    const versions = page.locator('.party-sync-versions');
    await expect(versions).toContainText('1.0 (host 1.1)');
    await versions.getByRole('button', {name:/Update/}).click();
    await expect(versions).toHaveCount(0);
    const actions = fs.readFileSync(path.join(root, 'arma-actions.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    expect(actions[0]).toEqual({action:'install-mod', slug:'arma-cwr-mfcti'});
    expect(actions).toContainEqual({action:'report-version',version:'1.1'});
  } finally {
    if (application) await application.close();
    fs.rmSync(root, {recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
});
