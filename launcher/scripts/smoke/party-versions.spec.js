const { test, expect, _electron } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

for (const mode of ['matched', 'still-different', 'sync-failed']) {
  test(`party version update refreshes the real panel: ${mode}`, async ({},testInfo) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-party-versions-'));
    let application;
    try {
      const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_PARTY_VERSIONS: mode };
      delete env.ELECTRON_RUN_AS_NODE;
      const args = [path.join(__dirname, 'entry.js')];
      if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
      application = await _electron.launch({ args, env });
      const page = await application.firstWindow();
      // Bootstrap navigates to Home. Wait for the catalog before changing views.
      await expect(page.locator('#home-newest-grid')).toContainText('Smoke Fixture Game');
      await require('./openFriends')(page);
      const versions = page.locator('.party-sync-versions');
      await expect(versions).toContainText('Fixture Mod 1.0 (host 2.0)');
      await expect(page.locator('.party-sync-ready')).toHaveCount(0);
      if(mode==="matched"){
        await expect(page.locator(".pb-lobby-jump")).toHaveCount(0);
        await expect(page.locator(".party-members")).toBeVisible();
        expect(await page.locator("#btn-party-ready").count()).toBeLessThanOrEqual(1);
        await page.locator(".pb-party-summary").evaluate(el=>el.scrollIntoView({block:"center"}));
        await page.screenshot(picture(testInfo.outputPath("lobby.png")));
      }
      await versions.getByRole('button', { name: 'Update Fixture Mod' }).click();
      if (mode === 'matched') {
        await expect(versions).toHaveCount(0);
        await expect(page.locator('.party-sync-ready')).toBeVisible();
      } else if (mode === 'still-different') {
        await expect(versions).toContainText('Fixture Mod 3.0 (host 2.0)');
        await expect(versions).toContainText('Fixture Host may need to update');
        await expect(versions.getByRole('button')).toHaveCount(0);
        await expect(page.locator('.party-sync-ready')).toHaveCount(0);
      } else {
        await expect(page.locator('#statusbar-msg')).toContainText('library sync is incomplete');
        await expect(versions.getByRole('button')).toBeEnabled();
        await expect(page.locator('.party-sync-ready')).toHaveCount(0);
      }
      const events = fs.readFileSync(path.join(root, 'party-version-events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
      const install = events.findIndex(e => e.event === 'install');
      // Startup can sync the library too. Check the sync triggered after installing.
      const sync = events.findIndex((e, i) => i > install && e.event === 'sync-start');
      expect(install).toBeGreaterThanOrEqual(0);
      expect(sync).toBeGreaterThan(install);
      expect(events[sync].installed).toBe(true);
      if (mode !== 'sync-failed') {
        const finish = events.findIndex((e, i) => i > sync && e.event === 'sync-finished' && e.published);
        expect(finish).toBeGreaterThan(sync);
        expect(events.slice(finish + 1).some(e => e.event === 'party-read' && e.published)).toBe(true);
      }
    } finally {
      if (application) await application.close();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
}
