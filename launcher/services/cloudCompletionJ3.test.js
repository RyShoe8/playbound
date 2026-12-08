'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const locations=require('./saveLocations');
const {mergeFixes}=require('./launchFixes/catalogFixes');
const wave=require('../../platform/scripts/catalog-waves/cloud-completion-J3-editions.json');
const research=require('../../platform/scripts/catalog-waves/cloud-completion-J3-editions.research.json');
test('J3 documents all three source decisions without redundant catalog writes',()=>{
 assert.deepEqual(wave,{id:null,operations:[]});assert.equal(research.outcomes.length,3);
 assert.equal(new Set(research.outcomes.map(r=>r.key)).size,3);
 for(const row of research.outcomes){assert.equal(row.sourceReviewComplete,true);assert.ok(row.sources.length);}
 assert.match(research.outcomes.find(r=>r.key.endsWith('/openmerc')).remainingRequirement,/CLNT and OMCL/);
});
for(const observation of research.publicObservations)test(`${observation.key}: retained false defeats parent campaign inheritance on all hosts`,()=>{
 const fixes=observation.installConfig.playbound_installer.fixes;
 assert.deepEqual(fixes,observation.expectedRetainedPolicy['installConfig.playbound_installer.fixes']);
 assert.equal(fixes.saves,false);
 for(const platform of ['win32','darwin','linux']){
  const merged=mergeFixes({saves:{path:'C:/unrelated-original-game/save',verified:'fixture only'}},fixes);
  assert.equal(locations.saveDirFor(observation.key.split('/')[0],{platform,fixes:merged}),null);
 }
});
