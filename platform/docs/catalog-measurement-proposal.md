# Launcher measurement proposal

This design has no active launcher collection. The existing offline analyzer accepts an approved export. Privacy review and explicit opt-in are prerequisites for an experiment with people.

## Data and consent

Use separate choices for install reliability, input use and performance. Explain the purpose, retention, recipients, withdrawal process and the effect of declining before collection. Declining must preserve normal launcher functions. Keep identifiers local until consent is recorded. Rotate opaque installation tokens by study window, and use separate random IDs for each install attempt or game session. Never use account identifiers, IP addresses, device fingerprints, room IDs, key presses, executable paths or file names. Honor revocation before upload and purge pending samples and affected exports before rebuilding reports.

Limit access to reviewers, record access, and delete raw study data within 30 days or earlier upon withdrawal. Confirm the retention policy and deletion behavior before collection. Do not deploy these proposed values without privacy approval.

## Input contract

Normalize into the strict JSONL contract in src/lib/publicFacts/metrics.ts. One file should contain a single study with compatible consent and sampling rules. The measurement tool filters a 30-day UTC interval ending before the supplied end date.

- A start event marks acceptance of an installation plan, before downloading. End it with success after file validation and installation, failure on a terminal error, or cancelled after explicit user cancellation. Use a new ID and retry flag for retries. A missing or contradictory end remains unknown. A successful launch needs independent evidence.
- On success, optional installedBytes is the logical byte total of verified, installer-owned game files. Count a shared file once. Exclude caches, temporary archives, symlink targets, player saves, shared runtimes and user-added mods. Omit when the manifest is incomplete. Send build, platform and edition together. The candidate report requires a homogeneous group and complete measurement of all successful attempts. Values use MiB.
- A session represents completed active play. Exclude launcher shutdown, background pauses and incomplete sessions. Use a unique session ID, seconds, edition, mods and publicMultiplayer. Never include private room identifiers. Only set baseOwned when matching base ownership is verified for this session. A recorded mod install alone cannot establish adoption.
- Only set controllerUsed when actual input source is observable with consent. Record one boolean covering a completed session, excluding menus and inactive connections. A connected device without evidence of use is insufficient. Omit unavailable measurements. The analyzer uses the first measured session per installation.
- Optional performance requires a comparable 120-second active gameplay interval after warmup with frames, sampleSeconds, build, platform, gpuClass, resolution and preset. Use the same scene and sampling method for each export. Omit intervals containing pauses, transitions, settings changes or incomplete measurements. Never infer FPS from launch or exit events. The offline tool accepts only the coarse classes in its schema and keeps the first eligible sample per installation.

## Safety and quality checks

1. Begin with synthetic fixtures and a local test build. Exercise opt-out, revocation, offline retry, duplicated events, out-of-order endings, cancellations and corrupt manifests. Inspect payloads and logs for forbidden fields. Verify removal of withdrawn samples.
2. Compare enabled and disabled runs on supported operating systems and low, middle and high hardware tiers. Use a reproducible scene and graphics preset. Alternate run order, repeat at least five times and compare frame time, peak memory, CPU utilization, network bytes and time to first interactive frame. Disable sampling when it materially affects results. Do not inject code into games or bypass anti-cheat.
3. Require at least 50 distinct consenting installations per group and its nonzero complement. Hardware samples require at least 100 per comparable group. Suppress overlapping rare combinations, cross-window differencing risks and biased samples after manual review. Report missing data and coverage before considering release.
4. Keep input, performance, mod adoption and time-band breakdowns internal. The public renderer accepts only reviewed installation outcomes, completed durations, homogeneous size estimates and completed session summaries. Review a dated candidate before adding it to PLAYBOUND_APPROVED_METRICS. Revoke by removing the entry, rebuilding and purging affected caches.
