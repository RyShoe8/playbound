const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { createSaveOperations } = require('./saveOperations');
const { createSaveData } = require('./SaveData');
const { createVerifiedLaunchContext } = require('./verifiedLaunchRoot');

test('verified root without Steam owner is bound before play and rechecked after staging', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-root-integration-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  const directory = path.join(game, 'appdata/savedgames');
  fs.mkdirSync(path.join(game, 'bins'), { recursive: true });
  fs.mkdirSync(directory, { recursive: true });
  const executable = path.join(game, 'bins/XR_3DA.exe');
  fs.writeFileSync(executable, 'synthetic executable marker');
  const config = path.join(game, 'fsgame.ltx');
  fs.writeFileSync(config, 'synthetic static configuration');
  const filter = { directory: { requires: 'verified-launch-root', path: {
    marker: 'bins/XR_3DA.exe', config: 'fsgame.ltx', child: 'appdata/savedgames', maxParents: 1,
    sha256: crypto.createHash('sha256').update(fs.readFileSync(config)).digest('hex'), launchContract: 'xr-engine-default',
  } }, files: ['*.sav', '*.dds'] };
  let args = [];
  const contextFor = () => ({ platform: 'win32', executable, exeDir: path.dirname(executable),
    verifiedLaunch: createVerifiedLaunchContext({ executable, gameSlug: 'lost-alpha', args, platform: 'win32' }),
    fixes: { saves: { win32: { path: filter, verified: 'Synthetic only; not gameplay tested' } } } });
  const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const operations = createSaveOperations({ saveData: sd, cloudSaves: {}, contextFor,
    loadSettings: () => ({}), saveSettings: () => {} });
  fs.writeFileSync(path.join(directory, 'slot.sav'), 'original');
  await assert.rejects(operations.afterPlay('lost-alpha'), /not captured/);
  await operations.captureLaunch('lost-alpha');
  args = ['-fsltx', 'custom.ltx'];
  await assert.rejects(operations.afterPlay('lost-alpha'), /root changed/);
  args = undefined;
  await assert.rejects(operations.snapshot('lost-alpha'), /root is unknown/);
  args = [];
  await operations.captureLaunch('lost-alpha');
  const captured = await operations.afterPlay('lost-alpha');
  assert.equal(captured.status, 'captured');
  await assert.rejects(sd.snapshot('lost-alpha', 'official', directory, { filter }), /recheck is required/);
  fs.writeFileSync(path.join(directory, 'slot.sav'), 'live progress');
  const copy = fsp.copyFile;
  t.mock.method(fsp, 'copyFile', async (from, to, ...rest) => {
    const result = await copy.call(fsp, from, to, ...rest);
    if (to.includes('.pb-filter-stage-')) fs.writeFileSync(config, 'changed config');
    return result;
  });
  await assert.rejects(operations.restore('lost-alpha', 'official', captured.id), /root changed/);
  assert.equal(fs.readFileSync(path.join(directory, 'slot.sav'), 'utf8'), 'live progress');
});
