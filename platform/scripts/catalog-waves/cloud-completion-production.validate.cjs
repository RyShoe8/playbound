'use strict';
const assert = require('node:assert/strict');

// Receipt-backed deployment state is independent of the historical prepared audit.
function validateProductionDeployment(deployment, receipt, targets, artifactFor) {
 assert.equal(typeof receipt.catalogApplied, 'boolean');
 assert.equal(receipt.expectedUniqueTargets, targets.size);
 assert.equal(receipt.gameplayTested, false);
 if (deployment) {
  assert.equal(deployment.receipt, 'docs/cloud-save-production-receipt.json');
  assert.equal(deployment.catalogApplied, receipt.catalogApplied);
  assert.equal(deployment.newClientReleaseStatus, receipt.newClientReleaseStatus);
 }
 if (!receipt.catalogApplied) return {catalogApplied:false,newClientReleaseStatus:receipt.newClientReleaseStatus};
 assert.ok(deployment, 'Applied receipt requires an explicit inventory productionDeployment');
 assert.equal(receipt.allBatchAppliesConfirmed, true);
 assert.equal(receipt.allPublicSetChecksConfirmed, true);
 assert.equal(receipt.verifiedAppliedTargets, targets.size);
 assert.equal(receipt.remainingTargetsAwaitingVerification, 0);
 assert.match(receipt.productionVerificationCompletedAtUtc || '', /^\d{4}-\d{2}-\d{2}T.*Z$/);
 assert.ok(Number.isFinite(Date.parse(receipt.productionVerificationCompletedAtUtc)));
 const seen = new Set();
 for (const batch of receipt.batches) {
  assert.equal(batch.applySucceeded, true);
  assert.equal(batch.verificationStatus, 'applied-and-public-set-verified');
  assert.equal(batch.publicSetMatchedTargets, batch.operationCount);
  assert.equal(batch.publicSetMismatches, 0);
  assert.match(batch.applyRunUrl || '', /^https:\/\/github\.com\/RyShoe8\/playbound\/actions\/runs\/\d+$/);
  assert.match(batch.applyCommit || '', /^[0-9a-f]{7,40}$/);
  const {wave, sha256} = artifactFor(batch.waveFile);
  assert.equal(batch.localArtifactSha256, sha256, 'Receipt must match final applied artifact');
  assert.equal(wave.id, batch.waveId);
  assert.equal(wave.operations.length, batch.operationCount);
  for (const op of wave.operations) {
   assert.ok(targets.has(op.key), `Unexpected deployment target: ${op.key}`);
   assert.ok(!seen.has(op.key), `Duplicate deployment target: ${op.key}`);
   seen.add(op.key);
  }
 }
 assert.deepEqual([...seen].sort(), [...targets].sort());
 if (receipt.newClientReleaseStatus === 'pending') assert.equal(receipt.status, 'catalog-applied-new-client-release-pending');
 return {catalogApplied:true,newClientReleaseStatus:receipt.newClientReleaseStatus};
}
module.exports = {validateProductionDeployment};
