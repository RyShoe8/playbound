# Public game facts pilot

The decision panels use existing data. Reviewed answers use a separate collection. Neither feature requires a launcher release. The production database remains authoritative. Do not copy fixture edits into production.

## Rollout settings

Set these server variables at build and runtime. Rebuild and invalidate catalog and sitemap caches when the list changes. These settings are independent.

| Variable | Example | Default |
| --- | --- | --- |
| PLAYBOUND_FACT_GAMES | openra,xonotic | Unset enables automatic display everywhere. Empty disables panels. A literal * allows all families. An explicit list restricts eligibility to its members. |
| PLAYBOUND_GROUP_NAV | off | Group secondary tabs on enabled games. Set off to restore the original navigation. |
| PLAYBOUND_ANSWER_GAMES | openra,xonotic | Inherits PLAYBOUND_FACT_GAMES. Pin this separately to preserve reviewed guides during a panel rollback. |
| NEXT_PUBLIC_CATALOG_ASSIGNMENT | pilot-v1 | unassigned. Public build-time value for detail events. |
| PLAYBOUND_APPROVED_METRICS | JSON array of approved summaries | Empty. Never include raw events or the internal report. |
| PLAYBOUND_REVIEWED_GUIDES | openra/install,xonotic/controls | No standalone guides. Only exact game/topic pairs count. |

Examples illustrate syntax and do not certify a title. The family setting allows a page to display useful data. It does not force empty sections. Each page uses its own public data on render, including after normal catalog cache refresh. Game panels need an actionable comparison, ownership rule, controls, multiplayer or technical information, or two useful details such as platform and download size. Edition panels require differences, technical information, or at least two useful details including documentation. A mod must have a specific requirement, source status, package size or other concrete detail. Generic compatibility disclaimers alone do not qualify. Sections disappear when their supporting data disappears. Approval, expiry and build checks still apply to reviewed answers. Standalone guide promotion, measurement releases and version tracking retain separate controls.

Assign the entire game family together. Panels, smaller hero chip rows, interaction tracking and extra Markdown facts use the family setting. Accuracy corrections to check labels, metadata, schema and installation copy apply globally. The support methodology lives at /standards#catalog-evidence.

Guide selection is a publication decision. Inspect the live instructions, official source, access terms, affected release and operating systems before adding an entry. Keep a review record with reviewer, URL, version, date and next check. Remove approval when the source or instructions materially change. Controls need a supported scheme with at least four bindings and verification or a source. Installation needs three distinct steps and no failed source check, physical-disc restriction or browser-only route. These minimums cannot replace editorial review.

Unapproved install and controls topics continue to redirect to the original hub tab. Reviewed pages link to themselves canonically. Old tab URLs continue to render directly so a cached permanent redirect cannot send the browser into a loop. Compare sitemap membership before and after a change. Removing an entry returns its URL to the legacy destination. Keep promoted URLs stable when rolling back just the panels.

## Audit

Run from platform after npm ci.

    node_modules/.bin/tsx scripts/audit-public-facts.ts --fixtures
    node_modules/.bin/tsx scripts/audit-public-facts.ts --database
    node_modules/.bin/tsx scripts/audit-public-facts.ts --snapshot

The fixture report includes offline development records, including draft and testing parents, and deduplicates slugs. Use the snapshot command for a separate historical estimate using the archived editorial baseline, playbound-features and cloud-completion public projections. The snapshot contains no mod inventory. A panel.ready flag describes available data, independent of publication, approval and family settings. Unmatched children are reported separately. Never import these reports into the catalog.

Use the second command with an existing read-only MONGODB_URI for the intended database. It reads three collections and emits counts, public routes, source hosts, release and platform information, without printing recipes, local paths, source notes, credentials or player data. It deliberately excludes seed merges and generated Official rows. Data is raw, so a missing edition link calls for investigation against the normalized page. Never use the offline report to make live coverage claims. A zero save-path count can mean that only dynamic or legacy locations exist.

## Verify a staging family

Start the development server from platform. The following example exercises the OpenRA installation guide locally. Only set the guide flag on a public deployment after review.

    PLAYBOUND_FACT_GAMES=openra PLAYBOUND_REVIEWED_GUIDES=openra/install npm run dev
    node scripts/check-public-facts.cjs http://127.0.0.1:3000
    npm run typecheck
    npm test -- DecisionPanel publicFacts launcherEnhancements seo.test.ts editionRedirects modSourceReview catalogRouteGuard GameCommerce sitemap jsonLdVideoGame compatibility.test.ts modCanonical.test.ts

The smoke script expects the OpenRA and Combined Arms fixtures to exist. Confirm the current staging records before using these checks against another origin. With no MongoDB, development mode permits published mod fixtures and omits store affiliate data and gear. Live statistics, hardware matching, admin views and database-backed tests need a development database.

Check 360, 768 and 1440 pixel viewports. On mobile compare two editions, then change the second choice. Confirm the linked edition, platform constraints and original game link. Check unpublished editions, broken and external mod sources, library and install actions, the multiplayer guide and the raw Markdown. Confirm no device-specific recommendation replaces a catalog fact. Check the controls and install redirects in an existing browser profile and a clean one.

## Measure and expand

Choose 24 treatment families and matched controls using at least 28 days of baseline data. Include a sparse game and a title requiring owned files. Start with three families for 72 hours, then 12 and 24. Track catalog_detail_selected by gameSlug, surface, section and optional entitySlug alongside existing page and installation events. Count anonymous family-level organic entrances separately from clicks on internal controls. Track actual citations and qualifying AI referrals separately from crawler visits. No public gameplay success or performance claims are inferred from these events.

Pause on an incorrect requirement, private data, a misdirected install or indexing regression. Disable the affected family, purge its cached documents, and recheck the source and destination. Evaluate after 6–8 weeks with matched traffic and conversion rates before expanding.

## Review and correction workflow

Use /admin/catalog-evidence with an existing admin account. No public API accepts these writes. Check the target page and public source, choose a game, edition or mod and specify the platform. Enter one answer, a limitation, optional ordered steps and a public HTTPS reference. Put a recommendation’s intended audience and rationale in the answer and its trade-off in limitations. Use the exact public edition slug. Use a build only when the catalog can establish it. Historical release observations can reference a previous release.

1. Preview and submit a draft. A different administrator checks applicability, rights, current version, credibility and whether readers could lose progress. Check specific instructions on the stated platform. Community reports cannot authorize risky steps. Keep personal paths, private source notes, credentials and commands out of every field.
2. Check the approved version against the proposed change. Approve, reject or retract with a reason. A pending edit leaves the old approved answer visible. The expected revision protects against simultaneous edits. Rejection drops the draft. Retraction removes both versions from the page. The queue displays the last five actions and the database retains up to 100 per scope.
3. Approval is separate from family enablement. The server omits expired, version-mismatched and unavailable answers. Expiry is exclusive at UTC midnight, at most 90 days after observation. Review the expired queue, reported issues and changes to ownership, release, dependencies and platform support. A new recipe may change behavior without changing version. Recheck those claims manually. Inspect the public page and Markdown after changes.
4. Only promote a game-wide editions, requirements, fixes, saves or mods guide if the task warrants its own URL. At least three distinct details are required. The source and steps must solve the task independently. Supply links to canonical related pages where applicable. An ineligible new guide is absent from the sitemap and returns 404 on anonymous document requests. Existing install and controls use the separate migration switch above.
5. Check indexes using node_modules/.bin/tsx scripts/ensure-indexes.ts with read access. Index creation follows the existing application process. CatalogEvidence uses a unique scope string as its document ID and has review, expiry and game lookup indexes. No content backfill is needed.

The sitemap, public catalog JSON and site edge may retain a previously served URL until refreshed. The answer is checked again on the actual page. For an urgent correction, retract, invalidate downstream caches including the games sitemap and public API, and check the canonical, Markdown and affected guide from an anonymous client. Keep still-valid guide families explicitly enabled during UI rollback.

## Repeatable checks

    node scripts/check-catalog-rollout.cjs http://127.0.0.1:3000 docs/catalog-smoke.json --preview

The example assumes no approved topic guides. Use a reviewed private manifest for staging. Each row describes a path and expected HTTP status. Add canonical (pathname), redirect, indexable, anchors, links, schemaTypes, forbidden and sitemap (for example /sitemaps/games.xml) as applicable. Use forbidden for unique, non-sensitive sentinel strings assigned to excluded test fixtures. These checks include scripts embedded in successful HTML responses. Use schemaTypes to require VideoGame identity and BreadcrumbList order. The checker requests each URL without following redirects, validates one heading and canonical, parses JSON-LD and checks expected links and sitemap membership. The preview option expects the site-wide noindex policy. Omit it for production. Check aliases, query tabs, retired editions, excluded mods, genuine missing records and each promoted guide. Verify keyboard navigation, source links, sparse pages, authorized previews, real installs and recovery on the supported systems.

## Frozen cohorts and weekly reporting

Keep all exports in an access-controlled directory outside version control. The scripts are read-only and emit JSON on standard output. They never change deployment settings.

    node_modules/.bin/tsx scripts/catalog-pilot.ts baseline.json > matched.json
    node_modules/.bin/tsx scripts/catalog-pilot.ts baseline.json observation.json > score.json

Freeze the original baseline file with its matched result. Use the same immutable input for all comparisons. Use a new version after any reassignment. The exact input contracts are in src/lib/publicFacts/pilot.ts and a synthetic example is in pilot.test.ts.

- Baseline fields are version, days, end (exclusive UTC YYYY-MM-DD) and rows. Each row has a unique game slug, segment (editions, mods, legacy or multiplayer), intent slug, treatment boolean, mobile fraction, trend fraction, depth count, owner, traits array and baseline totals. Nominate six treatment titles per segment. Order them by rollout wave. Cover Windows, macOS, Linux, restricted, sparse and broken. Use public data only. Match controls from the remaining rows within the same segment and intent. Inspect all distances and outliers before accepting the greedy matches.
- Supply non-brand clicks and impressions. Count entrances, actions (entrances with at least one primary action), installs (null if unobservable), indexed, eligible, queries, referrals and searchExits. Aggregate once per family, excluding duplicate URLs and query variants. Keep position groups, device breakdowns and indexing exclusion reasons with the source export. Query counts summed across families can overlap.
- Observation fields are version, start, days, hoursSinceWave, wave (3, 12 or 24), criticalErrors, canonicalsPassed, tasksPassed, annotations, p75 (lcpMs, inpMs and cls, or null) and rows with game and result totals. Include the assigned controls. Use identical periods across both arms. Record promotions, seasonal changes and major releases.
- Scores compare treatment change with control change using ratios. Raw totals cover the stated periods. The paired 95% intervals resample matched families 2,000 times. Review uncertainty and missing denominators. Small waves are safety checks. Review each wave manually after at least 72 hours. Pause on critical errors. A full cohort needs at least 42 days, a 10% relative click gain, a positive lower confidence bound for clicks and no material primary-action decline. Review installs, search displacement and field performance before a decision. The script cannot deploy anything.

## Citation audit

    node_modules/.bin/tsx scripts/citation-audit.ts subjects.json > run.json
    node_modules/.bin/tsx scripts/citation-audit.ts subjects.json completed-run.json > citations.json

Supply arrays of five objects for each of editions, compatibility, saves, fixes, multiplayer and mods. Objects contain game (title) and, for mod questions, mod (title). Select relevant public titles for each question and freeze these choices before the first run. The generator produces 30 prompts. Repeat with the same product, search mode, language and location on a dated schedule, in fresh sessions. Retain screenshots or references privately. The scorer rejects changed prompt text.

Record the visible answer claim and accuracy, eligible flag, competingSources and citations with url and supportsClaim. Use notes for exclusion reasons. Count all returned substantive answers including uncited answers. Exclude technical failures and unavailable search sessions consistently. Give at most one attributable citation per eligible response, requiring an accurate claim supported by a visible PlayBound page citation. Inspect redirects and actual source content manually. Compare referral sessions separately.

## Aggregate data release

Existing install clicks, installation, failure, game start and game end events do not guarantee a common attempt ID, a complete outcome, eligible base ownership or consent for public statistics. A launcher quit may create an incomplete session. Do not join by IP, time proximity, account or device fingerprint. No new launcher tracking is enabled. The internal dashboard counts events only.

    node_modules/.bin/tsx scripts/catalog-metrics.ts private.jsonl game-slug 2026-06-01 > private-report.json

Only process an approved, consent-filtered export. See src/lib/publicFacts/metrics.ts for the strict row schema. Each record has game, a separate opaque installation token, opaque attempt or session id, consent boolean, at (UTC ISO timestamp) and kind. Use start with retry flag, then success, failure or cancelled on the same ID. Use a fresh ID per retry. Include only completed session rows with seconds, publicMultiplayer boolean, mods and optional edition slug. Strip private room data. Remove revoked participants before export. Do not retain identifiers in the report.

The 30-day window excludes the end date. Conflicts and missing endings remain unknown. Durations use the median and nearest-rank 90th percentile. Small nonzero outcome cells suppress the entire outcome table. The internal adoption view counts distinct observed players with a recorded session using each edition, mod or six-hour UTC multiplayer band. These groups can overlap. It cannot measure all owners. Both sides of each split must have 50 installations. Never publish the internal section.

Before any release, have privacy and analytics reviewers check consent, withdrawals, bias, missing outcomes, overlap across windows, retention and uncertainty. Raise the threshold or suppress rare groups. Only approved candidate objects belong in the server-only array. The renderer rejects malformed, duplicate, future or week-old summaries. Clear the variable to withdraw. Launcher changes for installed footprint, build-specific performance and controller usage require separate review. A useful test protocol records build, coarse hardware class, resolution, graphics preset, frame-time sampling interval, run duration and explicit controller-use evidence. Measure overhead before deployment.

## Layout and rollback rehearsal

Use Python Playwright with Chromium installed. The test blocks third-party requests, uses anonymous sessions, and checks the OpenRA family and a sparse SuperTux page. The enabled run tests keyboard navigation, disclosure menus and mobile edition switching. The baseline run requires the panels to be absent. Use separate processes with identical catalog inputs.

    python3 scripts/check-catalog-layout.py http://127.0.0.1:3000
    python3 scripts/check-catalog-layout.py http://127.0.0.1:3029 --baseline

For the second process set PLAYBOUND_FACT_GAMES, PLAYBOUND_ANSWER_GAMES and PLAYBOUND_REVIEWED_GUIDES to empty strings. Keep PLAYBOUND_APPROVED_METRICS unset. Record the response sizes, request counts and DOM readiness timings as lab diagnostics. The enabled journey includes extra interactions and local server compilation affects timing. Collect field LCP, INP and CLS separately.

Run the optimized build with node_modules/.bin/next build and then npm run check:auth-urls to avoid the video metadata refresh when checking unmodified catalog content. The pinned Geist package serves the fonts locally. A passing build without MongoDB uses fixture fallbacks and is unsuitable for deployment. Repeat on staging with the authoritative database before enabling a family.

## Release observations and re-review

PLAYBOUND_RELEASE_TRACKING takes a comma-separated list of approved public game slugs, or * for all. It defaults to an empty list. The existing catalog version sweep records successful changes in ReleaseObservation. Repeated checks do not advance the first observation date. Each game, edition or mod retains the latest 50 changes. A rollback to an earlier build is a new observation. The history remains private, since a detected upstream release may differ from what the launcher installs.

In the evidence desk, select Check changed and broken sources. Each page checks up to 20 approved records against current catalog data. Keep paging through empty result pages while Next is available. The public resolver performs the same eligibility checks independently, even before an administrator opens the queue. New approvals include a private digest of relevant catalog settings to detect changes. Older approvals without that digest still receive the explicit date, availability and version checks. Reapprove them to capture their settings. The queue can detect catalog source failures. External references still require editorial inspection.

For a new answer, import a single JSON command through Preview a new draft from JSON or use the form. Imports are limited to new scopes and never authorize approval. Review the preview before submitting. Reject the pending draft to undo its content. The revision record remains for audit purposes. Use Edit for a correction to an existing scope.

- For recommendations select a public edition, record the audience, give the reason and describe a trade-off. When the edition covers fewer platforms than the base, choose a specific supported platform.
- For conflicts and dependencies identify the mod build and the required edition build, or the game build for an unscoped mod. Use public mod slugs from the same game. Enter prerequisites in installation order. The reviewer must verify the order, source and recovery instructions. The resolver checks for cycles, missing targets, version changes and conflicts along the required chain.
- For a tested restore choose a specific platform and build. Record the action and outcome, state which files are excluded and document the recovery result. Record an actual in-game restore separately from a file-only check.
- Use the release topic for dated developer notes. Each line contains version | YYYY-MM-DD | public HTTPS reference. Only distinct editions of the release with their own verified dates belong here. The average gap uses the earliest and latest documented dates across at least three versions. It is descriptive and does not predict the next release.
- An archive entry needs a documented or tested download, platform, build, exact filename and 64-character SHA-256. Check the file independently. The public page requires the matching catalog filename for games and editions, or the matching stored archive digest for a mod. The system never copies a private URL or derives a public digest from an unrelated file.

## Search Console and citation scorecard

In /admin/catalog-evidence, select the audit JSON and an aggregate period JSON. The browser processes these files locally. Use Search Console's page and query dimensions in that order with the same country, device and date filters across runs. Exclude staff and bot traffic from the outcome export. A minimal period object looks like this.

    {
      "start": "2026-01-01", "end": "2026-02-01",
      "search": [{"page": "/games/example", "query": "example save folder", "clicks": 2, "impressions": 60, "position": 7.5}],
      "outcomes": [{"game": "example", "entrances": 20, "actions": 3, "installs": null, "citations": 1, "eligibleResponses": 5, "referralSessions": 2}],
      "indexing": [{"page": "/games/example", "status": "indexed"}],
      "publishedGuides": ["/games/example/saves"]
    }

The example is synthetic. The end date is exclusive. Use indexed, excluded, duplicate or error from the URL inspection export. Absent URLs appear as unknown. Supply only eligible reviewed guide paths for publishedGuides. Leave out unmeasured families from outcomes and use null for unavailable installs. Use attributed citations only and independently classified AI referral sessions. The report consolidates canonical paths, aliases, known redirects, edition pages and mods by game. It drops brand queries and reports unmapped rows separately. Inspect the top impressions for each missing task. A suggestion to review a guide never authorizes publication.

    node_modules/.bin/tsx scripts/catalog-discovery.ts inventory.json period.json > report.json
    node_modules/.bin/tsx scripts/catalog-discovery.ts inventory.json period.json search-console.json public-catalog.json > report.json

The optional third file is a Search Analytics rows response with keys [page, query]. It replaces the search array. The optional fourth file is the public catalog JSON and supplies current guide URLs. The output omits query text. Review the source export for sampling, suppressed queries and position changes.

## Integration checks

With a trusted local MongoDB binary, set MONGOMS_SYSTEM_BINARY to its absolute path before running npm test. The review integration suite creates an ephemeral test database. It exercises real indexes, concurrent submissions, review separation, publication, version drift, withdrawal and historical probe deduplication. It mocks admin identity and catalog reads. It never writes to the production catalog.

The optional normalized measurement fields and launch requirements are in catalog-measurement-proposal.md.

## Five-player walkthrough

Use a fresh copy of this sheet for each candidate layout. Record the build, family, sparse example, date, facilitator and device mix. Before the session, have a reviewer write the accepted answers and working destinations for the selected platform. Include one restricted or original-media case. Pick the same third task for all five people. Alternate mobile and desktop starting points. Keep participant names, account identifiers, personal file paths and recordings out of the sheet.

Ask each player to start at the game page for each task. Avoid naming the section or pointing to a control.

1. “You want to play on this device with the features on this card. Which version would you choose and why? Show me how you would start.” Give a concrete goal that distinguishes at least two editions. Verify the selected destination, including its edition.
2. “Could you start with what you own today? Show me what else you would need.” Provide a fixed ownership scenario. Check the required game, media, purchase and runtime. Stop before any purchase or download.
3. “Where would you look for your save and what can you safely restore?” Alternatively ask “How would you get two friends into the same session and what would each person need?” Check the limitations as well as the headline answer.

Repeat the relevant question on the sparse page. Check that participants recognize when the evidence is incomplete. Record U for correct and unaided, H for correct with help, F for wrong or abandoned. Leave unobserved cells blank. Record errors and barriers in the final column.

| Participant | Device and input | Version | Ownership | Save or multiplayer | Sparse check | Barriers |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
| 5 | | | | | | |

Set tasksPassed only after five complete observations with at least four U results per task, all critical actions reachable and no unresolved critical errors. Resolve blockers and rerun affected journeys. Keep this small usability sample separate from the traffic experiment.

## Release record

Use one row per wave. Link to private test results and the frozen assignment version. Record times in UTC and leave the decision pending until the observation window closes.

| Families | Assignment | Start | Review time | Canonical and cache checks | Player checks | Critical errors | Owner and decision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | | | | | | | Pending |
| 12 | | | | | | | Pending |
| 24 | | | | | | | Pending |
| 6–8 week review | | | | | | | Pending |

Before launch, verify signed-out, signed-in, library, paid, original-media, unavailable and incompatible-device paths on staging. Follow the download and launcher targets on a test device. Record the exact game and edition received. Check keyboard focus, screen reader output, browser history, 200% zoom, slow loading and unavailable media. Verify the canonical destination of legacy tab links. For a rollback rehearsal retract one test answer, confirm its removal from HTML and Markdown, restore the prior layout while retaining eligible guides, then inspect anonymous responses and sitemap membership after cache invalidation. Record any discrepancy, owner, resolution and retest date.
