const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const { bindRuntime, DISTRIBUTION } = require('./luantiRuntimeBinding');
const { createSaveData } = require('./SaveData');
async function setup(t) {
 t.mock.method(require('./luantiPortableIdentity'), 'assertReviewedExecutable', () => {}); // explicit synthetic runtime identity; production verifier tested separately
 const root = await fs.mkdtemp(path.join(os.tmpdir(), 'luanti-binding-'));
 t.after(() => fs.rm(root, { recursive:true, force:true }));
 for (const d of ['bin','builtin','scratch','games/test']) await fs.mkdir(path.join(root,d), {recursive:true});
 for (const f of ['bin/luanti.exe','builtin/init.lua','games/test/game.conf']) await fs.writeFile(path.join(root,f),'fixture');
 const context = {platform:'win32',executable:path.join(root,'bin/luanti.exe'),launchArgs:['--gameid','test']};
 return {root,context,options:{descriptor:{version:1,distribution:DISTRIBUTION},contextFor:()=>context,saveData:createSaveData({snapshotRoot:path.join(root,'snapshots')}),scratchRoot:path.join(root,'scratch'),withClosedWorlds:work=>work(),assertCurrent:()=>{},validateDependencies:async()=>true}};
}
test('bound real SaveData treats missing worlds as no-saves',async t=>{const {root,options}=await setup(t);const b=bindRuntime(options);assert.equal(b.directory,path.join(root,'worlds'));assert.equal((await b.adapter.snapshot('fixture','official',b.directory)).status,'no-saves');});
test('binding rejects runtime changes, custom roots and Unix Wine',async t=>{const {context,options}=await setup(t);const b=bindRuntime(options);context.launchArgs=['--world','elsewhere'];assert.throws(b.assertCurrent,{code:'LUANTI_RUNTIME'});assert.throws(()=>bindRuntime(options),{code:'LUANTI_RUNTIME'});context.launchArgs=[];context.platform='linux';assert.throws(()=>bindRuntime(options),{code:'LUANTI_RUNTIME'});});
test('binding refuses missing dependency validation or unknown distribution',async t=>{const {options}=await setup(t);assert.throws(()=>bindRuntime({...options,validateDependencies:null}),{code:'LUANTI_RUNTIME'});assert.throws(()=>bindRuntime({...options,descriptor:{version:1,distribution:'unknown'}}),{code:'LUANTI_RUNTIME'});});
test('binding catches executable replacement and root mismatch',async t=>{const {root,options}=await setup(t);const b=bindRuntime(options);await assert.rejects(b.adapter.snapshot('fixture','official',root),/not bound/);await fs.appendFile(path.join(root,'bin/luanti.exe'),'changed');assert.throws(b.assertCurrent,{code:'LUANTI_RUNTIME'});});
