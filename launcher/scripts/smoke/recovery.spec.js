const { test, expect, _electron } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('repeated real child exits offer recovery and a successful retry resets it', async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pb-recovery-')));
  let application;
  try {
    const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_RECOVERY: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    const args = [path.join(__dirname, 'entry.js')];
    if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
    application = await _electron.launch({ args, env });
    const page = await application.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    await page.evaluate(() => window.playbound.install('smoke-fixture'));
    const gameSettings = path.join(root, 'games', 'smoke-fixture', 'player.ini');
    fs.writeFileSync(gameSettings, 'player-custom-setting=keep');
    const settings = () => JSON.parse(fs.readFileSync(path.join(root, 'settings.json')));
    const key = JSON.stringify(['smoke-fixture', 'official', '1.0']);
    const launch = () => page.evaluate(async () => {
      try { return await window.playbound.play('smoke-fixture', null, 'official'); }
      catch (error) { return { error: error.message }; }
    });
    expect((await launch()).error).toContain('exited immediately');
    expect(settings().launchRecovery[key].count).toBe(1);
    const pending = launch();
    const prompt = page.locator('.pb-prompt-overlay.open');
    await expect(prompt).toContainText('has closed before it could start twice');
    // A preference saved while the prompt is open must survive the action.
    const concurrent = settings();
    concurrent.recoveryTestPreference = 'changed-while-prompt-open';
    fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify(concurrent));
    await prompt.getByRole('button', { name: 'Turn off graphics enhancement', exact: true }).click();
    expect((await pending).error).toContain('Graphics enhancement turned off');
    expect(settings().graphicsEnhancements['smoke-fixture:official']).toBe(false);
    expect(settings().graphicsEnhancements['smoke-fixture:community']).toBe(true);
    expect(settings().recoveryTestPreference).toBe('changed-while-prompt-open');
    expect((await launch()).status).toBe('launched');
    expect(settings().launchRecovery[key]).toBeUndefined();
    expect(fs.readFileSync(gameSettings, 'utf8')).toBe('player-custom-setting=keep');
    const events = fs.readFileSync(path.join(root, 'recovery-events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    expect(events.filter(e => e.name === 'launchAttempted')).toHaveLength(3);
    const failures = events.filter(e => e.name === 'launchFailed');
    expect(failures).toHaveLength(2);
    expect(failures.every(e => e.data.code === 'EARLY_EXIT' && e.data.exitCode === 17)).toBe(true);
    expect(events.filter(e => e.name === 'editionLaunched')).toHaveLength(1);
  } finally {
    if (application) await application.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
