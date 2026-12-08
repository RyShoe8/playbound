'use strict';
// Read-only consistency check; never applies catalog waves.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8').replace(/^\uFEFF/,''));
const inv=read('docs/cloud-save-rollout-inventory.json'),audit=inv.preparedCoverageAudit;
const games=new Map(inv.games.map(g=>[g.gameSlug,g]));assert.equal(games.size,inv.games.length);
const targets=new Set();
for(const file of audit.waveFiles)for(const op of read(file).operations){
 const [slug,edition]=op.key.split('/');const game=games.get(slug);assert.ok(game,op.key);
 const entry=edition?game.editions.find(e=>e.slug===edition):game;assert.ok(entry,op.key);
 assert.equal(entry.preparedApplied,false);assert.ok(entry.preparedWaves.includes(file));targets.add(op.key);
}
assert.equal(targets.size,audit.uniquePreparedTargets);assert.equal(audit.applied,false);
const {validateProductionDeployment}=require('./cloud-completion-production.validate.cjs');
const deployment=validateProductionDeployment(inv.productionDeployment,read('docs/cloud-save-production-receipt.json'),targets,file=>{
 const bytes=fs.readFileSync(path.join(root,file));
 return {wave:JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')),sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex')};
});
const counts={};let aliases=0;
for(const game of inv.games){
 counts[game.status]=(counts[game.status]||0)+1;assert.notEqual(game.status,'needs-research');
 assert.equal(new Set(game.editions.map(e=>e.slug)).size,game.editions.length);
 for(const entry of [game,...game.editions])if(entry.researchReport)assert.ok(fs.existsSync(path.join(root,entry.researchReport)),entry.researchReport);
 for(const edition of game.editions)if(edition.status==='verified-generated-inheritance'){
  aliases++;assert.equal(edition.parentCoverageStatus,game.status);assert.match(edition.coverageNote,/no independent recipe/);
 }
}
assert.deepEqual(counts,audit.baseStatusCounts);assert.equal(aliases,53);
assert.equal(read('platform/scripts/catalog-waves/cloud-completion-virtual-editions.research.json').editions.length,aliases);
const gaps=inv.games.flatMap(g=>g.editions.filter(e=>['edition-save-contract-unverified','inherited-recipe-unverified','explicit-save-opt-out','review-required-existing-opt-out'].includes(e.status)).map(e=>g.gameSlug+'/'+e.slug));assert.deepEqual([...gaps].sort(),[...audit.priorEditionAcceptanceGapsOutsidePreparedWaves].sort());
console.log(JSON.stringify({passed:true,games:games.size,preparedTargets:targets.size,verifiedGeneratedAliases:aliases,baseBlockers:audit.blockedBaseGames.length,editionBlockers:audit.blockedEditions.length,remainingEditionAcceptanceGaps:gaps.length,historicalPreparedApplied:false,...deployment,gameplayTested:false},null,2));

const coverage=read('platform/scripts/catalog-waves/cloud-completion-coverage.research.json');
const publicCatalog=read('platform/scripts/catalog-waves/cloud-completion-coverage.public.json');
const publicEditions=read('platform/scripts/catalog-waves/cloud-completion-coverage.editions.public.json');
assert.deepEqual([...games.keys()].sort(),publicCatalog.games.map(g=>g.slug).sort());
assert.equal(publicEditions.games.length,196);
const publicReal=publicEditions.games.flatMap(g=>{
 assert.equal(g.error,undefined);
 return g.editions.filter(e=>!String(e.id).startsWith('virtual:')).map(e=>g.gameSlug+'/'+e.slug);
});
assert.equal(publicReal.length,105);
assert.deepEqual([...publicReal].sort(),coverage.realEditions.map(e=>e.key).sort());
for(const row of coverage.realEditions){
 const [slug,edition]=row.key.split('/');const entry=games.get(slug).editions.find(e=>e.slug===edition);
 assert.ok(entry,row.key);assert.equal(entry.status,row.classification,row.key);assert.ok(row.classificationBasis);
}
assert.equal(coverage.counts.preparedOperations,targets.size);
assert.equal(coverage.counts.unmappedRealEditions,0);
assert.equal(coverage.counts.unmappedGames,0);
console.log(`Independent population coverage passed: 196 games, 105 real edition records, zero missing classifications. ${targets.size} denotes prepared operations.`);
