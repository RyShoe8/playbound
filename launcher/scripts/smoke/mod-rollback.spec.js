const { test, expect, _electron } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { snapshotModFiles } = require('../../services/autoUpdate');

// Real preload, trusted IPC, settlement and restore; only catalog and folder
// opening are substituted. Files are synthetic, not a gameplay compatibility test.
for (const mode of ['accepted', 'edited', 'interrupted']) {
  const edited = mode === 'edited';
  const interrupted = mode === 'interrupted';
  test(`manual mod rollback ${mode}`, async ({}, testInfo) => {
    // macOS exposes its temp folder through /var -> /private/var. Canonicalize
    // the fixture, not production inputs: rollback still rejects symlink paths.
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-mod-smoke-')));
    const target = path.join(root, 'games', 'fixture');
    const incoming = path.join(root, 'incoming');
    const dir = path.join(root, 'mod-rollbacks', interrupted ? 'fixture-mod.snapshot-12345678-abcd-1234-abcd-123456789abc' : 'fixture-mod');
    fs.mkdirSync(target, { recursive: true }); fs.mkdirSync(incoming);
    fs.writeFileSync(path.join(target, 'mod.txt'), 'old');
    fs.writeFileSync(path.join(incoming, 'mod.txt'), 'new');
    const files = snapshotModFiles(incoming, target, {}, dir);
    fs.writeFileSync(path.join(target, 'mod.txt'), edited ? 'player edit' : 'new');
    fs.writeFileSync(path.join(target, 'settings.txt'), 'preserve settings');
    fs.writeFileSync(path.join(root, 'installed.json'), JSON.stringify({ __mods__: {
      'fixture-mod': { title: 'Fixture Mod', version: '2', baseGameSlug: 'smoke-fixture', dir: target,
        rollback: { dir, targetDir: target, fromVersion: '1', toVersion: '2', fileStamps: {}, accepted: !interrupted, interrupted, ...files } },
    } }));
    const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root };
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    let app;
    try {
      app = await _electron.launch({ args, env });
      const page = await app.firstWindow();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
      await app.evaluate(({ ipcMain, shell }) => {
        ipcMain.removeHandler('get-mod-detail');
        globalThis.modDetailReads = 0;
        ipcMain.handle('get-mod-detail', () => {
          globalThis.modDetailReads++;
          return { slug: 'fixture-mod', title: 'Fixture Mod', installed: true, downloadKind: 'direct-zip' };
        });
        shell.openPath = async folder => { globalThis.modBackupOpened = folder; return ''; };
      });
      await page.evaluate(async () => {
        const { openModDetail } = await import('./boot.js');
        await openModDetail('fixture-mod');
      });
      const panel = page.locator('#mod-rollback-controls');
      const rollback = panel.getByRole('button', { name: 'Roll back previous mod version' });
      await expect(rollback).toBeEnabled();
      await expect(panel).toContainText(interrupted ? 'The update was interrupted' : 'Saved version: 1');
      await rollback.click();
      const prompt = page.locator('.pb-prompt-overlay.open');
      await expect(prompt).toContainText('Files you changed after the update will be preserved');
      await expect(rollback).toBeDisabled();
      await prompt.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(rollback).toBeEnabled();
      expect(fs.readFileSync(path.join(target, 'mod.txt'), 'utf8')).toBe(edited ? 'player edit' : 'new');
      await rollback.click();
      await prompt.getByRole('button', { name: 'Roll back', exact: true }).click();
      await expect.poll(() => app.evaluate(() => globalThis.modDetailReads)).toBeGreaterThanOrEqual(2);
      if (edited) {
        await expect(panel).toContainText('Player-changed files were preserved');
        await expect(rollback).toBeHidden();
        await panel.getByRole('button', { name: 'Open backup' }).click();
        await expect.poll(() => app.evaluate(() => globalThis.modBackupOpened)).toBe(dir);
        expect(fs.readFileSync(path.join(target, 'mod.txt'), 'utf8')).toBe('player edit');
        const saved = JSON.parse(fs.readFileSync(path.join(root, 'installed.json'))).__mods__['fixture-mod'];
        expect(saved.rollback.needsReview).toBe(true);
        expect(saved.version).toBe('2');
      } else {
        await expect(panel).toBeHidden();
        expect(fs.readFileSync(path.join(target, 'mod.txt'), 'utf8')).toBe('old');
        await expect.poll(() => fs.existsSync(dir)).toBe(false);
        const saved = JSON.parse(fs.readFileSync(path.join(root, 'installed.json'))).__mods__['fixture-mod'];
        expect(saved.version).toBe('1');
        expect(saved.rollback).toBeUndefined();
      }
      expect(fs.readFileSync(path.join(target, 'settings.txt'), 'utf8')).toBe('preserve settings');
      await page.screenshot(picture(testInfo.outputPath('mod-rollback.png')));
      expect(errors).toEqual([]);
    } finally {
      if (app) await app.close();
      // root is the exact isolated temporary directory created above.
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
}
