const {test}=require('node:test'),assert=require('node:assert/strict');
const r=require('./cloud-completion-G5.research.json'),{mergeFixes}=require('../../../launcher/services/launchFixes/catalogFixes'),locations=require('../../../launcher/services/saveLocations');
for(const g of r.guards)for(const platform of ['win32','linux','darwin'])test(g.key+' '+platform+' retains opt-out instead of base inheritance',()=>{
 const fixes=mergeFixes(g.baseFixes,g.expected.installConfig.playbound_installer.fixes);assert.equal(fixes.saves,false);
 assert.equal(locations.saveDirFor(g.key.split('/')[0],{platform,fixes,installDir:'C:/synthetic/base',home:'C:/synthetic/home',documents:'C:/synthetic/Documents'}),null);
 assert.equal(locations.supportsCloudSaves(g.key.split('/')[0],{platform,fixes}),false);
});
for(const o of r.outcomes)test(o.editionSlug+' completed review names concrete ownership requirement',()=>{assert.equal(o.status,'reviewed-technical-blocker');assert.equal(o.providerManaged,false);assert.ok(o.requiredCapability.length>100);assert.ok(o.sourcePins?.length||o.sources?.length);});
test('G5 proposes no unsupported mutation',()=>{assert.equal(r.proposedOperationCount,0);assert.equal(r.guards.length,3);assert.ok(r.sourceReceipts.filter(r=>r.status!==403).every(r=>/^[0-9a-f]{64}$/.test(r.sha256)));});
