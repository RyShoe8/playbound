// Synthetic files only; no installed game/save content is opened.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const wave = require('./cloud-testing-ready-TR-C.json');
const research = require('./cloud-testing-ready-TR-C.research.json');
const locations = require('../../../launcher/services/saveLocations');
const { createSaveData } = require('../../../launcher/services/SaveData');
const field = 'launcherInstall.fixes';
test('seven assigned games have guarded policies; blocked backups are explicitly disabled', () => {
  assert.equal(research.games.length, 7);
  assert.equal(wave.operations.length, 7);
  assert.deepEqual([...new Set(research.games.map(g => g.slug))].sort(), ['ballisticng','initial-unity','librecorsa','richard-burns-rally-rally-sim-fans','blastlane-racers','bang-average-football','bombanana'].sort());
  for (const g of research.games) {
    assert.ok(g.sources.length >= 3); assert.match(g.verification, /not gameplay tested/);
    const ops = wave.operations.filter(op => op.key === g.slug);
    assert.equal(ops.length, 1);
    if (g.status.startsWith('blocked')) {
      assert.ok(g.technicalBlocker.length > 100);
      assert.equal(ops[0].set[field].saves, false);
    }
  }
  for (const op of wave.operations) {
    assert.equal(op.kind, 'game'); assert.deepEqual(op.expected, { [field]: null });
    assert.deepEqual(Object.keys(op.set), [field]); assert.deepEqual(Object.keys(op.set[field]), ['saves']);
    for (const profile of Object.values(op.set[field].saves || {})) if (profile) {
      assert.match(profile.verified, /not gameplay tested/); assert.ok(profile.notice.length <= 300);
    }
  }
  assert.ok(!wave.operations.some(op => /hyperdisc/.test(op.key)));
});
const fixtures = {
  ballisticng: { include: ['Campaign/main.sav','Campaign/custom/event.sav','Precision/event.sav','Stats/progress.bin'], exclude: ['Campaign/settings.ini','Stats/auth.token','Times/lap.dat','Ghosts/lap.dat','Config/preferences.ini'] },
  'initial-unity': { include: ['Save.iusave'], exclude: ['InitialUnityRebornSavePrefs.txt','cert.json','Ghosts/Local/lap.iuorep','auth/session.token'] },
  'bang-average-football': { include: ['q1.json','q2.json','q3.json'], exclude: ['settings.json','token.json','logs/log.txt','backup/q1.json'] },
  'richard-burns-rally-rally-sim-fans': { include: ['0slot0_Driver.lsp','1slot2_Other.lsp'], exclude: ['pfDriver.rbr','pfDriver.acm','car/setup.lsp','rallysimfans_personal.ini','plain.lsp'] },
};
for (const op of wave.operations) {
  if (op.set[field].saves === false) continue;
  for (const [platform, rule] of Object.entries(op.set[field].saves)) {
    if (!rule) continue;
    test(`${op.key}/${platform}: real SaveData filtered backup/restore and platform/root boundaries`, async t => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-TR-C-'));
      t.after(() => fs.rmSync(root, { recursive: true, force: true }));
      const install = path.join(root, 'package');
      const exeDir = op.key === 'ballisticng' && platform === 'darwin' ? path.join(install, 'BallisticNG.app/Contents/MacOS')
        : op.key === 'richard-burns-rally-rally-sim-fans' ? path.join(install, 'rsf_launcher') : install;
      fs.mkdirSync(exeDir, { recursive: true });
      const ctx = { platform, executable: path.join(exeDir, platform === 'win32' ? 'game.exe' : 'native-game'), exeDir,
        installDir: path.join(root,'wrong-recorded-dir'), home: path.join(root,'home'), documents: path.join(root,'redirected-documents'),
        appData: path.join(root,'roaming'), localAppData: path.join(root,'local'), xdgDataHome: path.join(root,'custom-xdg-data'), fixes: op.set[field] };
      const selector = rule.path.directory.requires === 'native-runtime' ? rule.path.directory.path : rule.path.directory;
      if (selector.marker) {
        assert.equal(locations.saveDirFor(op.key, ctx), null);
        const file = path.join(install, selector.marker); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'synthetic package marker');
      }
      const dir = locations.saveDirFor(op.key, ctx);
      assert.ok(dir && dir.startsWith(root), 'root remains within synthetic fixture');
      if (selector.marker) assert.equal(dir, path.join(install, selector.child));
      assert.equal(fs.existsSync(dir), false, 'resolving does not create saves');
      if (platform !== 'win32') {
        assert.equal(locations.saveDirFor(op.key, { ...ctx, executable: path.join(exeDir,'windows.exe') }), null);
        assert.equal(locations.saveDirFor(op.key, { ...ctx, executable: null }), null);
      }
      const { include, exclude } = fixtures[op.key];
      const put = (name, value) => { const file = path.join(dir,name); fs.mkdirSync(path.dirname(file), { recursive:true }); fs.writeFileSync(file,value); };
      for (const name of include) put(name, 'old synthetic progress');
      for (const name of exclude) put(name, 'private setting sentinel');
      const sd = createSaveData({ snapshotRoot: path.join(root,'snapshots') }), filter = locations.policyFor(op.key,ctx).filter;
      const snap = await sd.snapshot(op.key,'official',dir,{ filter });
      assert.equal(snap.status,'captured'); assert.equal(snap.files,include.length);
      for (const name of exclude) assert.equal(fs.existsSync(path.join(snap.dir,name)),false);
      for (const name of include) put(name,'new synthetic progress');
      await sd.restore(op.key,'official',dir,snap.id,{ filter });
      for (const name of include) assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'old synthetic progress');
      for (const name of exclude) assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'private setting sentinel');
      assert.equal(locations.saveDirFor(op.key,{ ...ctx, fixes: {} }),null,'removed recipe does not return');
      assert.equal(locations.saveDirFor(op.key,{ ...ctx, fixes: { saves:false } }),null);
    });
  }
}
test('Windows-only recipes never inherit host Unix save roots; provider profile stays disabled', () => {
  for (const slug of ['initial-unity','richard-burns-rally-rally-sim-fans','librecorsa','blastlane-racers','bombanana']) {
    const fixes = wave.operations.find(op => op.key === slug).set[field];
    for (const platform of ['darwin','linux']) assert.equal(locations.supportsCloudSaves(slug,{platform,executable:'/synthetic/native',fixes}),false);
    if (fixes.saves === false) assert.equal(locations.supportsCloudSaves(slug,{platform:'win32',executable:'synthetic.exe',fixes}),false);
  }
});
