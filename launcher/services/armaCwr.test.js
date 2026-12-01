const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cwr = require('./armaCwr');

test('GOG selection uses Remastered and never the classic or bundled helper EXE', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-cwr-'));
  try {
    fs.writeFileSync(path.join(root, 'ColdWarAssault.exe'), '');
    assert.throws(() => cwr.remasteredRoot({ dir: root }, 'win32'), /Remastered/);
    for (const p of ['BIN', 'DTA', 'mods/@MFCTI']) fs.mkdirSync(path.join(root, 'Remastered', p), { recursive: true });
    for (const p of ['PoseidonGame.exe', 'PoseidonGame', 'mods/@MFCTI/mod.json']) fs.writeFileSync(path.join(root, 'Remastered', p), '{}');
    assert.equal(cwr.launchInfo({ dir: root }, 'official', ['arma-cwr-mfcti'], 'win32').exe, path.join(root, 'Remastered', 'PoseidonGame.exe'));
    assert.equal(cwr.launchInfo({ dir: root }, 'official', [], 'linux').exe, path.join(root, 'Remastered', 'PoseidonGame'));
    assert.throws(() => cwr.launchInfo({ dir: root }, 'fdfmod', [], 'win32'), /missing/);
    assert.deepEqual(cwr.installStatus({ dir: root }, 'official', ['arma-cwr-mfcti'], 'win32'), {baseInstalled:true, contentInstalled:true});
    assert.deepEqual(cwr.installStatus({ dir: root }, 'official', ['arma-cwr-ww4'], 'win32'), {baseInstalled:true, contentInstalled:false});
    assert.deepEqual(cwr.installStatus({ dir: root }, 'fdfmod', [], 'win32'), {baseInstalled:false, contentInstalled:false});
    assert.deepEqual(cwr.installStatus(null, 'official', [], 'win32'), {baseInstalled:false, contentInstalled:false});
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('mod selection is explicit, stable and rejects conflicting total conversions', async () => {
  assert.deepEqual(cwr.selectedFolders('official'), []);
  assert.deepEqual(cwr.selectedFolders('official', ['arma-cwr-mfcti','arma-cwr-ffur']), ['@ffsx85','@MFCTI']);
  assert.throws(() => cwr.selectedFolders('fdfmod', ['arma-cwr-amazing-animation']), /own configuration/);
  assert.throws(() => cwr.selectedFolders('official', ['arma-cwr-ww4','arma-cwr-ffur']), /same configuration/);
  assert.throws(() => cwr.selectedFolders('official', ['../../bad']), /unsupported/);
  const agent = await import('../../platform/game-host/armaCwr.js');
  for (const edition of ['official','fdfmod','csla-ii']) assert.deepEqual(agent.cwrModFolders(edition, ''), cwr.selectedFolders(edition));
  for (const mod of Object.keys(cwr.MODS)) assert.deepEqual(agent.cwrModFolders(null, mod), cwr.selectedFolders(null,[mod]));
  assert.deepEqual(agent.cwrModFolders(null,'arma-cwr-mfcti;arma-cwr-ffur'), cwr.selectedFolders(null,['arma-cwr-mfcti','arma-cwr-ffur']));
});

test('old launch flags cannot activate an unselected mod', () => {
  const args = cwr.launchArgs(['--mod','@AmazingAnimation','--mods-dir=old','--display-mode','borderless'], '/game', 'official', []);
  assert.deepEqual(args, ['--display-mode','borderless','--mods-dir',path.join('/game','mods'),'--mod','']);
});

test('install readiness and launch use the requested edition after another edition was last used', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-cwr-editions-'));
  try {
    const make = (name, mod) => {
      const dir = path.join(root, name);
      for (const child of ['BIN', 'DTA', `mods/${mod}`]) fs.mkdirSync(path.join(dir, child), { recursive: true });
      fs.writeFileSync(path.join(dir, 'PoseidonGame.exe'), '');
      fs.writeFileSync(path.join(dir, 'mods', mod, 'mod.json'), '{}');
      return { dir, exe: path.join(dir, 'PoseidonGame.exe'), editionSlug: name };
    };
    const official = make('official', '@MFCTI');
    const fdf = make('fdfmod', 'finmod');
    const game = { ...fdf, editions: { official, fdfmod: fdf } };
    const base = cwr.editionInstall(game);
    assert.equal(base.dir, official.dir);
    assert.equal(cwr.launchInfo(base, 'official', ['arma-cwr-mfcti'], 'win32').dir, official.dir);
    assert.deepEqual(cwr.installStatus(base, 'official', ['arma-cwr-mfcti'], 'win32'), { baseInstalled: true, contentInstalled: true });
    assert.equal(cwr.editionInstall(game, 'fdfmod').dir, fdf.dir);
    assert.equal(cwr.editionInstall(game, 'csla-ii'), null);
    assert.equal(cwr.editionInstall({ ...fdf, editions: { fdfmod: fdf } }), null);
    assert.equal(cwr.editionInstall(official), official);
    assert.throws(() => cwr.editionInstall(game, '__proto__'), /Unsupported/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('public server joins select the matching edition and refuse unknown or conflicting content', () => {
  assert.deepEqual(cwr.serverSelection(''), {edition:'official', modSlugs:[]});
  assert.deepEqual(cwr.serverSelection('official'), {edition:'official', modSlugs:[]});
  assert.deepEqual(cwr.serverSelection('fdf-mod-1.3'), {edition:'fdfmod', modSlugs:[]});
  assert.deepEqual(cwr.serverSelection('ffur-85-2008;mfcti-1.16'), {edition:'official', modSlugs:['arma-cwr-ffur','arma-cwr-mfcti']});
  assert.throws(() => cwr.serverSelection('csla-2.2;fdf-mod-1.3'), /incompatible/);
  assert.throws(() => cwr.serverSelection('fdf-mod-1.3;playbound-aa-1.25p2-ww4'), /own configuration/);
  assert.throws(() => cwr.serverSelection('--mod=evil'), /cannot install/);
  assert.throws(() => cwr.serverSelection('constructor'), /cannot install/);
  assert.throws(() => cwr.serverSelection('__proto__'), /cannot install/);
});
