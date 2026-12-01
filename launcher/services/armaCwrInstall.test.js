const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { installCwrEdition } = require('./armaCwrInstall');

test('failed ARMA overlay preserves the existing edition and retail copy; success selects only its own content', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-cwr-install-'));
  const source = path.join(root,'retail'), target = path.join(root,'edition');
  try {
    for (const dir of ['BIN','DTA','mods/@AmazingAnimation']) await fs.mkdir(path.join(source,dir),{recursive:true});
    await fs.writeFile(path.join(source,'PoseidonGame.exe'),'retail');
    await fs.writeFile(path.join(source,'mods/@AmazingAnimation/mod.json'),'{}');
    await fs.mkdir(target); await fs.writeFile(path.join(target,'keep.txt'),'old installation');
    const install = extractOverlay => installCwrEdition({ sourceDir:source, gameDir:target, edition:'fdfmod', platform:'win32', extractOverlay });
    await assert.rejects(install(async () => { throw new Error('bad archive'); }), /bad archive/);
    assert.equal(await fs.readFile(path.join(target,'keep.txt'),'utf8'),'old installation');
    await assert.rejects(install(async () => {}), /missing/);
    const result = await install(async next => {
      await fs.mkdir(path.join(next,'mods/finmod'),{recursive:true});
      await fs.writeFile(path.join(next,'mods/finmod/mod.json'),'{}');
    });
    assert.equal(result.exe,path.join(target,'PoseidonGame.exe'));
    assert.deepEqual(await fs.readdir(path.join(target,'mods')),['finmod']);
    assert.equal(await fs.readFile(path.join(source,'mods/@AmazingAnimation/mod.json'),'utf8'),'{}');
    assert.deepEqual((await fs.readdir(root)).sort(),['edition','retail']);
    await assert.rejects(installCwrEdition({sourceDir:source,gameDir:source,edition:'fdfmod',platform:'win32'}), /separate/);
    // Runner temp roots and user install folders may resolve through junctions.
    const alias = path.join(root, 'retail-alias');
    await fs.symlink(source, alias, process.platform === 'win32' ? 'junction' : 'dir');
    for (const destination of [alias, path.join(alias, 'new-edition')]) {
      await assert.rejects(installCwrEdition({sourceDir:source,gameDir:destination,edition:'fdfmod',platform:'win32'}), /separate/);
    }
    assert.equal(await fs.readFile(path.join(source,'PoseidonGame.exe'),'utf8'),'retail');
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
