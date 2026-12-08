'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validateProductionDeployment:validate}=require('./cloud-completion-production.validate.cjs');
function fixture() {
 const deployment={receipt:'docs/cloud-save-production-receipt.json',catalogApplied:true,newClientReleaseStatus:'pending'};
 const receipt={catalogApplied:true,expectedUniqueTargets:2,gameplayTested:false,allBatchAppliesConfirmed:true,allPublicSetChecksConfirmed:true,verifiedAppliedTargets:2,remainingTargetsAwaitingVerification:0,productionVerificationCompletedAtUtc:'2026-12-08T04:00:00Z',newClientReleaseStatus:'pending',status:'catalog-applied-new-client-release-pending',batches:[{waveFile:'fixture.json',waveId:'fixture',operationCount:2,applySucceeded:true,verificationStatus:'applied-and-public-set-verified',publicSetMatchedTargets:2,publicSetMismatches:0,applyRunUrl:'https://github.com/RyShoe8/playbound/actions/runs/123',applyCommit:'abcdef1',localArtifactSha256:'fixture-hash'}]};
 const artifact={wave:{id:'fixture',operations:[{key:'a'},{key:'b/edition'}]},sha256:'fixture-hash'};
 return {deployment,receipt,artifact,run(){return validate(this.deployment,this.receipt,new Set(['a','b/edition']),()=>this.artifact);}};
}
test('confirmed deployment can coexist with historical unapplied preparation and pending client',()=>{
 const f=fixture();assert.deepEqual(f.run(),{catalogApplied:true,newClientReleaseStatus:'pending'});
});
test('partial receipt stays unapplied without demanding final artifact hashes',()=>{
 const f=fixture();f.receipt.catalogApplied=false;f.deployment=undefined;f.artifact=null;
 assert.equal(f.run().catalogApplied,false);
});
for(const [name,mutate] of Object.entries({
 'missing inventory deployment':f=>{f.deployment=undefined;},
 'premature inventory application':f=>{f.receipt.catalogApplied=false;},
 'failed apply':f=>{f.receipt.batches[0].applySucceeded=false;},
 'public mismatch':f=>{f.receipt.batches[0].publicSetMismatches=1;},
 'incomplete public count':f=>{f.receipt.batches[0].publicSetMatchedTargets=1;},
 'missing aggregate confirmation':f=>{f.receipt.allPublicSetChecksConfirmed=false;},
 'stale artifact hash':f=>{f.artifact.sha256='changed';},
 'duplicate target':f=>{f.artifact.wave.operations[1].key='a';},
 'unexpected target':f=>{f.artifact.wave.operations[1].key='other';},
 'missing final UTC':f=>{f.receipt.productionVerificationCompletedAtUtc=null;},
 'client status mismatch':f=>{f.deployment.newClientReleaseStatus='released';}
}))test(`rejects ${name}`,()=>{const f=fixture();mutate(f);assert.throws(()=>f.run());});
