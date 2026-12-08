# Cloud-save production receipt procedure

Final result: **catalogApplied:true**, 124 public targets matched, zero mismatches at **2026-12-08T03:20:31.5342620Z**. Matching client release/build pending (0.3.250 source only); gameplayTested:false. The receipt records all successful applies. Historical prepared audit flags remain false; productionDeployment records current state. The procedure below preserves the original verification requirements. No polling, deployment, DB access or source edits are part of this procedure.

## Record the actual batches

Use `cloud-save-production-receipt.json`. Its local wave hashes are preparation fingerprints, not proof of what ran. For each batch, record the applied commit/artifact, wave ID, exact target count, successful workflow URL and completion time. Confirm the unique combined target set is exactly 124, without duplicates or omissions. Do not replace source-only/no-operation decisions with catalog mutations.

Record failed attempts separately. The initial Reactive Drop guard stopped before writes. Correction `bb888d92` submits a dotted `installConfig.playbound_installer.fixes` guard with expected null; public derived installer configuration must not be treated as the raw DB object. Parent subsequently confirmed run `47976192677` succeeded and all 50 public targets matched. Initial batch 2 run `47976459040` stopped before writes on three J2 derived-versionLabel guards; corrected commit `b09ad503`, run `47977247863`, subsequently succeeded and all 50 public targets matched. Preserve the applied stored fixes through normalization; do not repair mismatches by copying generated public configuration into storage.

## Verify each completed batch

After the parent confirms a successful apply, record its result without promoting the entire inventory. Check exact `set` values against fresh public responses for every target in that applied artifact. For editions, compare the relevant fixes field through the public normalization path, including Reactive Drop; distinguish stored guard evidence from derived public presentation. Record the UTC check time, checked count and mismatches. A green workflow alone does not prove public visibility. If any target is missing, stale or different, leave that batch unverified and retain the inventory's unapplied state; report exact keys/fields to the parent, without broad sync or new writes.

The existing read-only `check-cloud-public.cjs --applied` checker can compare assembled Release files after confirming those files are the actual applied artifacts. The parent owns running/checking production workflows. No success timestamps or result values should be guessed.

## Final documentation update after parent confirmation

1. Require successful applies and zero-mismatch public set checks for every batch and all 124 unique targets. Parent may provide authoritative receipts; clearly attribute checks not rerun here.
2. Complete the production receipt: `catalogApplied:true`, all confirmation flags true, and `status:catalog-applied-new-client-release-pending`. Keep `gameplayTested:false` and the launcher release pending until a separately verified matching release/build exists.
3. Update the inventory and coverage/review documents together. Record the completed rollout separately from historical earlier rollout evidence, retain pre-application statuses as history, and distinguish catalog-applied recipes, applied safety opt-outs and provider/no-operation decisions. Do not mark zero-operation J3 as a newly written catalog change.
4. Preserve zero unreviewed gaps, the 11 base blockers, 17 edition blockers, conditional KOTOR separate-copy requirements, all platform/payload exclusions and generated-alias inheritance limits. Catalog application does not resolve a source-backed blocker or enforce KOTOR manual isolation.
5. Report capability-gated additions as requiring a matching launcher release/build containing the required capabilities. Already supported preserved platform recipes retain their existing scope; do not imply they all became unusable until the new release.
6. Reconcile counts, record exact applied/public receipt links, and verify that no source wave, selector, schema, pending wave or gameplay claim changed during the docs-only update. Record the review's local America/Chicago date separately from actual UTC receipt timestamps.

## Current boundary

Source freeze remains in force. Initial source/wave1 commit: `31805578`; guard/normalization correction: `bb888d92`. Parent reports 23 normalization tests and 124 strict schema operations passed. These checks do not establish production application. Parent has now supplied all successful apply and public-set confirmations, recorded in the receipt.

Receipt terminology: capability availability depends on a matching launcher release/build, not signing status. Parent reports 1,136 full tests passed with zero failures, 78 outside fixtures, typecheck/lint passed, 23 edition normalization tests, and additional check `F11passed` (retained verbatim without guessing its grouping). Batch 1 public verification was approximately 2026-12-08T03:10Z; its exact timestamp remains unset. The final all-124 check completed at 2026-12-08T03:20:31.5342620Z, supplied by parent and preserved verbatim.

## Independent deployment state

Keep `preparedCoverageAudit.applied:false` and each `preparedApplied:false` as historical preparation evidence; do not rewrite their status taxonomy when production succeeds. After all confirmations, add inventory `productionDeployment` with `receipt:"docs/cloud-save-production-receipt.json"`, `catalogApplied:true`, and `newClientReleaseStatus:"pending"`. The receipt holds applied batches and exact final UTC verification; the inventory validator reports deployment separately from `historicalPreparedApplied:false`.

The validator requires all successful batch receipts, zero public mismatches, exact counts, final artifact SHA-256 hashes and wave IDs, and exactly the prepared target set without duplicates or omissions. Refresh receipt artifact hashes only after final success and confirmation that those bytes match the applied artifacts. A partial receipt remains `catalogApplied:false`; it does not require final fingerprints yet. Tests use synthetic receipts and do not imply production confirmation.
