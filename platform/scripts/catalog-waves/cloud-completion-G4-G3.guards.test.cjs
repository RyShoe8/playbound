const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const refinement=require('./cloud-completion-G4-G3.guard-refinement.json');
const records=require('./cloud-completion-G4-editions.research.json').publicConfigReceipts;
for(const name of ['cloud-completion-G4-editions.json','cloud-completion-G3-luanti.requires-launcher.json'])for(const op of require('./'+name).operations)if(op.kind==='edition')test(op.key+' narrow guard preserves raw config without derived versionLabel',()=>{
 const field='installConfig.playbound_installer.fixes';assert.deepEqual(Object.keys(op.expected),[field]);assert.deepEqual(Object.keys(op.set),[field]);
 const [slug,edition]=op.key.split('/'),record=records.find(r=>r.slug===slug).editions.find(e=>e.slug===edition),raw=structuredClone(record.installConfig);if(raw.playbound_installer)delete raw.playbound_installer.versionLabel;
 assert.deepEqual(raw.playbound_installer?.fixes??null,op.expected[field]);
 const applied=structuredClone(raw);applied.playbound_installer??={};applied.playbound_installer.fixes=structuredClone(op.set[field]);
 const withoutInstaller=c=>{const x=structuredClone(c);delete x.playbound_installer;return x;},withoutFixes=c=>{const x=structuredClone(c.playbound_installer||{});delete x.fixes;return x;};assert.deepEqual(withoutInstaller(applied),withoutInstaller(raw));assert.deepEqual(withoutFixes(applied),withoutFixes(raw));assert.equal(Object.hasOwn(applied.playbound_installer,'versionLabel'),false);
 const receipt=refinement.changes.find(r=>r.key===op.key);assert.equal(receipt.unrelatedConfigIdentical,true);assert.deepEqual(receipt.expectedFixes,op.expected[field]);assert.equal(crypto.createHash('sha256').update(JSON.stringify(op.set[field])).digest('hex'),receipt.setFixesSha256,'set fixes semantically unchanged');
});
test('Luanti base game guard stays game-scoped',()=>{const op=require('./cloud-completion-G3-luanti.requires-launcher.json').operations.find(o=>o.kind==='game');assert.deepEqual(Object.keys(op.expected),['launcherInstall.fixes']);assert.deepEqual(Object.keys(op.set),['launcherInstall.fixes']);});
