# PlayBound V1 review · Windows 0.3.289

## What is ready to try

This unsigned Windows candidate uses PlayBound’s normal application identity, playbound:// links and production API. Installing can replace the existing Windows app. The package includes the redesign. It does not contain the sample accounts or a copy of the preview server. It has not been uploaded. The separate local website runs on http://127.0.0.1:3216 with temporary data and includes the phone layout. A phone screenshot represents a browser viewport.

The review index covers all 92 planned entries and 22 extra views with 201 distinct images. Each entry points to at least one relevant view. Several share a component, principally launch, server selection and Inbox. A screenshot establishes visual coverage for the state shown. The 20 entries labelled “Needs live review” rely on a device, role, external service or game session for full verification. The 72 other entries have sample screen evidence. These are not production sign-offs.

## Changes to check first

- From Home, open Games, Editions and Deals. Try multiple genres, tags, prices, multiplayer options and the device filter. Existing game, edition and deal card details stay in place.
- Compare Installed and Owned. Owned includes installed copies and imported store titles. Its counts and filters use the merged account and device inventory. The web API needs the matching account-scope change for complete results. A source that cannot load should leave other games visible and explain how to retry.
- In Play Together, change the edition or server after players ready up. A genuine change invalidates the old selection. The same server can be selected again without clearing ready status. On narrow phones the server address and copy control get their own row.
- Check Friends, Inbox, Events, and the signed-in server controls. Review Arena, Forge and Orbit separately from Multi Pass. Sample subscription, machine and backup data do not incur charges.
- Compare the new screenshots with the implementation plan. The message example shows composing a private note. Delivery uses account notifications. It does not demonstrate a persistent conversation history.

## Verification performed

| Area | Evidence from this review |
| --- | --- |
| Windows | 1,900 launcher checks passed, 9 skipped. 49 standard smoke tests passed. Three opt-in tests also passed separately for device handoff, simulated cloud machines and an idle native test host. Four packaged-app checks passed. |
| Installer | The embedded app.asar matched the unpacked archive. 38 selected files matched source. Verified version, app identity, redesign flag, SHA-512, block map presence and absence of the checked fixture files. Windows reports an unsigned installer. |
| Site and game host | 520 tests passed across 86 selected web and integration files. Four game-host campaign checks passed. The final local Next build completed, including TypeScript. |
| Layout | Reviewed 46 signed-in paths at seven widths, 54 public layout cases and 52 signed-out cases. The final Inbox, ready room, match room and dispute checks covered 1187, 390 and 320 pixels. The sample server IP stayed on one line with a 44-pixel copy target at both phone widths. |
| Party and guest | Two signed-in test users and a guest. Tested simultaneous readiness, stale requests, conflicting joins for one remaining slot, chat, role limits, session expiry and two launch requests reaching one shared launch attempt. Game clients were simulated. |
| Campaign and tournament | Local campaign recap edits, stale writes, reload and result restrictions. Tested tournament check-in, seed locking, private match access, result disputes, organizer corrections and the audit trail. |
| Library | The isolated test inventory had 100 installed titles, 104 distinct titles owned and four uninstalled. The store outage case retained 102 and displayed an incomplete-source warning. Tested the save conflict chooser with two sample backups and no overwrite. |

## Performance sample

The final packaged Windows run timed the first account label, then the first card after navigation over 20 warm switches per view. Timings vary by machine and load.

| Sample catalog | Cold startup | Games p95 | Library p95 | Input to next frame p95 | Main process RSS change |
| --- | ---: | ---: | ---: | ---: | ---: |
| 255 games | 1,735 ms | 16 ms | 28 ms | 17 ms | +36 MiB |
| 1,000 games | 1,258 ms | 65 ms | 46 ms | 47 ms | +43 MiB |

The longest observed renderer task was 557 ms at 1,000 games. The memory delta measures this short loop only. Keep profiling first render and large libraries before claiming startup or memory problems are solved.

## Repeating the checks

1. In platform, run `npm run preview:review` in the isolated test configuration with PB_LOCAL_LIBRARY and PB_LOCAL_ACCOUNT_FILE set to 1. It uses local MongoDB and writes temporary test account data outside the packaged app. Keep the file private. Restart the isolated preview before repeating the room scenario.
2. In launcher, use `node scripts/preview-room-check.cjs --screens --inbox`, then `node scripts/preview-room-check.cjs --screens`. Use `node scripts/preview-room-check.cjs --screens --composer` for the unsent discussion draft and its related-topic lookup. Run `node scripts/preview-screen-check.cjs --extended` for the layout matrix.
3. After building the Windows package with the redesign flag, run `node scripts/preview-check.cjs --packaged`. Run `node scripts/preview-launcher-screens.cjs --packaged` separately with each of `--backups`, `--message` and `--couch-code` for synthetic desktop scenarios.
4. Use docs/playbound-redesign-release.md in the repository for feature flags, campaign agent setup, staging checks and rollout.

## Before public release

- Verify the matching site and API in staging, including the signed-in store inventory and opening an existing launcher installation through the updater.
- Finish real two-player OpenRA and Wolfenstein ET matches with independently authenticated seats, verified outcomes and a resumed chapter. Verify guest voice, physical phone handoff, game streaming, input and saves on a second device.
- Exercise the payment provider’s test fulfillment, reversal and recovery with the matching hosting services. Do not use real transactions for this check.
- Confirm native macOS and Linux builds, real phone browsers, signed Windows distribution and the live-only states in the review. No public deployment, customer provisioning, purchases or public update-feed changes were made in this review.
