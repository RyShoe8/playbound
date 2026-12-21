# Arena hosting catalog implementation plan

**Status** — Implemented in the working tree. Production cutover and monitoring are pending.

### Release and recovery

1. Deploy the game-host changes with the existing VPS configuration intact. Confirm that each successful startup test records the installed binary revision or server version. Re-run tests missing that evidence in Game tests before enabling new offers. A previous pass without a matching version or revision cannot verify a new installation.
2. Deploy the platform. Before activation the customer catalog continues reading the legacy tiers. Open Admin → Hosting → Arena → Games as an administrator. Review differences by game, edition, region and slot package, saved server permissions, and event and rotation issues. Refresh after any change. The migration preview is read-only and must be approved separately from edits.
3. Resolve conflicts first. Review the seven-night preview under Admin → Events. Existing planner rows with no explicit mode retain their legacy behavior. Explicitly choose a mode when converting a row. Keep the existing cron schedule. Set `ARENA_EVENT_PLANNER_PAUSED=1` to suspend new nightly generation independently of the existing events. Set `ARENA_STATUS_LEGACY=1` to disable the new editor readouts independently.
4. Choose **Review changes → Activate reviewed catalog** once the differences have been reviewed and the VPS is healthy. This writes an immutable revision containing the original and effective tier snapshots, rules, protected starts and migration differences, then changes the active pointer only if the reviewed revision still matches. A stale submission needs a fresh review. No catalog wave is involved.
5. Compare the site and launcher for each active package. Check a protected restart, a new server, a disallowed switch and a hosted night using isolated accounts. Monitor provisioning, restart denials, inventory discrepancies and reservation failures for 48 hours.
6. For a regression open **Revision history and recovery** on the same Games tab. Review the target and blocked servers. Reconcile any new entitlements before rollback. The action restores the preceding policy through a new revision and invalidates the hosting caches. The first rollback returns to the legacy tier resolver. It does not restore billing, customer data or the entire database.

## 1. Outcome

An admin should be able to answer three questions from one row on **Admin → Hosting → Arena → Games**. Which plan includes this game or edition? Can customers create or restart it? If they cannot, what needs attention?

Keep the existing Plan, Subscriptions, Customer servers, Billing and Support tabs. Remove tier switching only inside Games. Keep pricing, Stripe IDs, slot packages, billing, subscriptions, regions, existing servers, worlds and backups intact. Forge and Orbit license rules, community rotation and free party eligibility stay independent. Share runtime facts with them without applying Arena subscription rules.

## 2. Baseline and diagnosis

The live admin review counted base games and editions separately for server options. These are observations to reconcile, not migration targets.

| Tier | Public games | Public options | Existing starts alone | Outside picker | Listed despite warning |
|---|---:|---:|---:|---:|---:|
| Basic | 39 | 44 | 32 | 17 | 9 |
| Pro | 54 | 64 | 13 | 17 | 11 |
| Extreme | 68 | 80 | 0 | 18 | 18 |

- The launch setup in `launchPlan.ts` can disable inclusion and creation while retaining the existing-start flag. `servers.ts` requires inclusion as well. A checked flag alone grants nothing and says nothing about actual customer server counts.
- `tier.ts` adds some games on read, merges lower tiers into higher ones and can persist inherited rows. `planFit.ts` separately classifies games for previews. OpenRA editions can inherit a base entry. These paths complicate removal and can make a saved edit appear to reverse itself.
- The admin tier API checks publication and current VPS readiness when adding selections. Existing saved entries can remain. The public lineup and customer offers use other filters. A failed health lookup can also look like every game failed. A warning by itself does not establish a broken server.

## 3. Admin experience

Use the current PlayBound table, typography, dropdowns, status badges and confirmation dialogs. No additional admin page. Keep the default view focused on assigned games and issues. Make eligible unassigned games one click away.

1. Show Basic, Pro and Extreme totals above the table. Each gives unique games and distinct server options. Clicking a total filters by effective coverage including inherited options. Show a separate Needs attention count and the last successful VPS check with Refresh.
2. Search by game, edition or slug. Provide All, Assigned, Ready to add, Existing only, Disabled and Needs attention filters. Preserve search and expanded rows during refresh.
3. Group by game with nested editions. Give the base game a selectable row only when it actually has a supported server. An edition-only parent is a heading. Show a summary when editions have different plans. Expand matching editions on search. Use stable profile keys, never titles, for edits.
4. Keep five visible columns on desktop. On mobile stack each game with labeled controls and expandable editions. Make actions keyboard accessible and use text alongside color.

| Game or edition | Minimum plan | Availability | Server status | Customer access |
|---|---|---|---|---|
| AssaultCube | Basic | Available | Ready | Basic, Pro, Extreme |
| OpenRA → Combined Arms | Pro | Available | Ready | Pro, Extreme |
| Team Fortress 2 | Extreme | Available | Ready | Extreme |
| Battlefield 1943 → Reborn | Unassigned | — | Ready · Testing | Publish before offering |

Illustrative rows only. Do not save these examples as assignments.

5. Expand details for affected regions, supported slots, whether caps are enforced, idle shutdown policy, resource samples and confidence, recipe, last test, active and saved customer server counts, and links to the exact game integration or VPS test. Replace generic warnings with actionable reasons such as “Testing — publish game”, “Dallas — server files missing”, “Edition recipe missing” or “VPS check unavailable — last verified 18 minutes ago”.
6. A sticky Save bar shows the number of changed options, Discard and Review changes. Preview old → new values, gained and lost tiers, changed public counts and affected servers. Require explicit confirmation for lost restart access. Never silently edit sibling editions. No bulk changes in the initial release.

## 4. Rules

Minimum plan controls eligibility for new customers and servers. Basic includes all tiers, Pro includes Pro and Extreme, Extreme includes Extreme. Unassigned has no new offers. Disable the availability control for unassigned rows. Keep a previous plan when temporarily disabling a game.

| Availability | New server or switch into game | Start or restart saved server | Already running |
|---|---|---|---|
| Available | Yes, if eligible | Yes, if entitled | Unchanged |
| Existing customers only | No | Only protected saved servers | Unchanged |
| Disabled | No | No, including automatic recovery | Unchanged until stopped |

- Recommend labeling the middle option **Existing servers only**. It protects a saved server, not every future creation by that subscriber. Raising the minimum plan preserves previously valid starts on the original subscription, server ID and game/edition. Reassignment, cloning or switching games cannot transfer that exception. Deletion or subscription termination ends it. A deliberate customer plan downgrade follows existing subscription rules. Never grant a restart that was blocked before migration.
- If unassigning would strand saved servers, offer Existing servers only instead. Require a reviewed disable before removing access. Allow stop, backup export and deletion subject to existing permissions. A restore into a new server follows creation rules. Apply subscription standing, maintenance, capacity, purchased slot, game cap and regional restrictions independently.
- Keep publication, technical readiness and plan assignment separate. A game may pass its VPS test while in Testing. Show it to admins, withhold new public offers. Do not require editorial publication for an otherwise valid protected restart. Runtime restrictions and hard safety blocks always win.
- Use the same recipe mapping and verified readiness used by integration status and dedicated VPS tests. Evaluate the exact edition and target region. A working edition must never make an unsupported base offerable. Distinguish known failure from stale or unavailable health. Retain the last good result with timestamp, avoid per-row network calls, and never change saved assignments on probe failure. Proposed initial freshness window is 15 minutes. Beyond that, pause new provisioning in the affected region pending refresh. Keep descriptive listings marked temporarily unavailable. Recheck target health before starting and report a retryable error if unknown.
- Keep real capacity limits, validated hardware requirements and game-specific restrictions. Show incomplete calibration as information. Do not silently promote an admin selection based on a stale recommendation. Avoid publishing an option that has no valid slot package. Keep Valheim's ten-player rule and Reborn's public-only restriction.

## 5. Implementation sequence

### A. Audit before writing

Build a read-only report using the production database, current game-host health and existing resolver outputs. Load all three raw tier documents separately from effective tiers. Include profiles, editions, recipe aliases, hidden and unpublished records, allowed mods, regional restrictions, active subscriptions and saved server IDs. Check current web and launcher offers per tier, region and enabled slot package and actual start permissions. No server starts, customer notifications or catalog wave.

Reconcile every discrepancy by key. Start with Medal of Honor, Deus Ex HX, OpenSpades, Unreal Tournament, Fistful of Frags, No More Room in Hell, OpenRCT2 and Alien Swarm. Investigate the excluded Re-Volt base separately from its online edition. Identify missing aliases, dedicated-only games, genuine installation failures and stale rows. Record evidence and proposed fixes. Do not infer permission to publish, change prices or install files from a mismatch.

**Gate** — Every existing server and public option has a proposed disposition. Ambiguous cases stay on existing behavior until reviewed.

### B. Build one policy and one eligibility resolver

- Introduce a versioned Arena catalog in MongoDB, keyed by canonical game and edition profile. Store minimum plan, availability, existing regional and mod restrictions, revision, editor and timestamps. Keep protected-server exceptions scoped to the original subscription/server/profile. Preserve per-tier restrictions where they differ.
- Keep technical data derived from existing catalog, integration, profile and host records. Reuse existing recipe resolution. Inventory is the union of supported profiles, saved assignments and customer server references, including orphaned records for diagnosis. Do not create an offer from a name alone.
- Return separate decisions for plan inclusion, public display, creation, start and denial reasons. Feed these into the admin preview, marketing counts, per-game hosting pages, sitemap, hardware planner, sales readiness, customer picker, launcher, control panel and overlay. Revalidate mutations server-side, including direct API calls, game switching, restores, scheduled restarts and recovery. A smaller package may legitimately show fewer choices. Explain why.
- Replace read-time enrollment, inherited writes, hardcoded preview tiers and implicit edition expansion with explicit saved policy once migrated. Retain recipe compatibility and technical limits. Keep DB outages distinct from an empty catalog. Do not fall back to selling seed games.
- Add an admin-only read and targeted change endpoint under existing hosting APIs. Admin Viewer is read-only. Validate keys, revision, role, impact and restrictions on save. Reject stale edits and reload the diff. Prevent legacy Plan saves or deployment scripts from rewriting game assignments. Invalidate hosting and inventory caches after successful writes. Never flush unrelated catalog data.

### C. Migrate without disrupting customers

1. Snapshot original tier documents, effective results and references securely. Generate a dry run with counts and itemized differences. Use the lowest tier that actually allows new creation. Map effective start-only access to protected existing servers. Ignore ineffective checkbox combinations as grants. Preserve explicit disables and existing edition exceptions.
2. Flag non-monotonic tier access, creation without restart, different regional rules, missing profiles and any change to a customer entitlement for review. Do not broaden access to resolve conflicts automatically.
3. Write an inactive candidate revision via an explicit, idempotent hosting migration. Refuse if source revisions changed. Run the new resolver alongside the old and compare by action, region, package and server. Report disagreements without changing responses.
4. Enable the new admin view read-only first. Review the final diff and validate production VPS availability. Briefly lock catalog edits for cutover, recheck changes and switch all consumers to the approved revision together. No billing changes, runtime restarts or downtime for playing customers.

### D. Verify and release

- Unit tests cover all tiers, availability states, grandfathered restarts, blocked starts, unpublished parents, hidden editions, region mismatch, stale health and exact slot limits. Test OpenRA editions, Re-Volt, Reborn, OpenRCT2 and different plan levels for base and edition.
- Integration tests exercise the full migration twice, concurrent saves, stale admin forms, Admin Viewer restrictions, direct API bypass attempts, cache refresh, backup/restore and rollback. Assert unchanged prices, Stripe IDs, subscriptions, server IDs and worlds.
- Compare web, launcher and admin at identical tier, region and slot inputs. Test keyboard and small screens. Use isolated test subscriptions and unlisted test rooms for create, start, stop and restart. Do not charge customers, rent hardware or interrupt active servers. Verify older launchers still consume the existing API shape.
- Monitor creation and restart failures, unavailable hosts, mismatched offer counts and authorization denials for 48 hours. Roll back immediately for unexpected lost access, unintended new entitlements or public exposure of unpublished games. Restore the previous resolver and snapshot, invalidate caches, retain an audit log and reconcile any post-cutover edits and newly created servers before reopening catalog writes. Never restore the whole database.
- Retire old catalog writers and compatibility paths only after the monitoring window and a tested rollback. Keep the audit and a repeatable read-only consistency check available in existing hosting diagnostics.

## 6. Events and Game Nights

### Schedule first

Keep /admin/events as the only Events landing page. The live review found 266 checkboxes and the event table starting about 4,268 pixels down a 720-pixel viewport. The current query takes the latest 100 records in descending order. A large schedule can obscure today's events.

- Put **New event** and **Manage Game Nights** in the header. Show the next scheduled night, local time and hosting state in a compact summary. Open on Live and upcoming, with live first and the nearest future event next. Provide Drafts, Past, Cancelled and Needs attention views, search by title, game or edition, and filter by date and hosting type. Use indexed server-side filtering and pagination, including records beyond the first 100.
- Default rows show date and timezone, title and edition, event status, hosting, RSVPs and Edit. Use plain labels such as “Registration open”. Keep feature/unfeature, cancel and delete in a labeled menu. Show reservation impact before cancellation and keep destructive confirmation separate. Preserve existing event links, RSVP counts and permissions. On small screens use stacked rows.
- Move nightly automation into a collapsible settings view on this page. Show enabled, local start time, searchable timezone and duration first. Put warmup, grace, repeat spacing and weighting under Advanced. Show a seven-night preview using the actual scheduler, with conflicts and skipped picks explained. Preview makes no writes or announcements. Saving changes affects future generation only.
- Replace the checkbox wall with the shared searchable game and edition picker. Show selected count and filters for Selected, Dedicated ready, Other multiplayer and Needs attention. Expand the matching parent when searching for an edition. Preserve the saved rotation, weights and cooldowns. Selection for Game Nights never enrolls a rental or places a server into general rotation.

### Dedicated hosting behavior

- Both manual creation/editing and nightly scheduling use the same canonical profile and region lookup. Offer only published multiplayer games and eligible public editions for new events. Keep historical references visible. A parent with edition-only hosting cannot reserve its base recipe. Show the supported edition directly. Preserve native, peer-hosted, virtual LAN and streamed multiplayer events without demanding a dedicated server.
- Show two distinct choices where supported. **PlayBound hosted** reserves a dedicated server. **Event only** schedules the gathering without a PlayBound reservation. Default to hosted for eligible dedicated selections with event hosting enabled. Make event-only explicit for dedicated games when hosting is unavailable. Never silently downgrade a promised hosted night. Preserve current event-only bookings until intentionally changed.
- Use shared technical eligibility plus existing event policy, capacity and scheduling rules. Arena minimum plan, checkout and customer-only restrictions never decide Game Night eligibility. Show technical readiness separately from reservation status. A ready install does not guarantee capacity for Friday.
- Validate the exact game, edition, region, player count, availability window and hosting choice on save, schedule generation, reservation and warmup. If blocked, show the actual reason and route to fix it. For future automated hosted picks, try the next eligible selection under existing repeat rules. If none qualify, flag the gap. Leave existing bookings intact and flag regressions for review.
- Extend the existing reservation flow to manual hosted events. Use stable event IDs and idempotent operations so edits, retries and overlapping cron runs cannot create duplicate reservations, servers or Discord announcements. For rescheduling, secure the replacement before releasing the old reservation. Release only the affected reservation on cancellation. Do not interrupt another event or player session.
- Display Event only, Reservation pending, Reserved, Starting, Live, Needs attention or Ended using the event, reservation and actual runtime. A missing reservation on a hosted event is an issue. Only advertise a join action after the correct server is healthy. Keep public event pages, launcher events, reminders and Discord notifications consistent. No changes to announcement timing or recipients.

## 7. Game installation and integration status

Implement the shared technical resolver before building the Arena, Events and game editor views. One server-side result per game, edition, region and recipe feeds all consumers. Batch the catalog and host lookups, reuse the same timestamped snapshot across a request and invalidate affected entries after an install, update, recipe change or VPS test. No probes or server starts on page render.

| Surface | What it should answer |
|---|---|
| Games → Install | Can players install the client on each supported OS? Separately, are the dedicated files installed and tested on the target host? |
| Games → Status | Does the exact base or edition support hosting, and what evidence supports its integration result? |
| Connect → Game Servers | Where can an admin install, update or test the recipe, including unpublished games? |
| Events | Can this specific game night use a dedicated server and is capacity reserved? |
| Hosting → Games | Can a customer create or restart this option on their plan? |

- Add a compact **Dedicated server** section to the existing Install screen and reuse it in the Status check details. Show the supported editions, resolved recipe, region/node, installed and available server versions when known, last test time and outcome, readiness, and exact blocker. Show the next action with a link directly to that game or edition in VPS tests. Limit actions to authorized roles. Display “Unknown” rather than inventing version numbers.
- Replace the current recipe-only live verdict in integrations/status.ts. Track capability, installation, test evidence, current health and publication separately. A recipe alone cannot pass the dedicated check. Missing files, unsafe port configuration, failed tests and stale health must not appear green. A successful test must match the installed version or known installation revision. No real-player join is required.
- Report genuine non-dedicated games as not applicable. Show “Edition only” for a base game with dedicated editions and list their individual results. Do not mark unsupported bases ready or let one successful edition cover a failing sibling. Surface partial failures in the parent summary. Never count an unknown or blocked required check as complete.
- A technically ready Testing game can pass its server installation check while staying excluded from new Events and public sales. Missing Arena enrollment, disabled sales or lack of event capacity never invalidate a working installation. Do not change existing client install checks, purchasing, controller support, editorial scores, catalog status or publishing automatically.

### Delivery and release gates for these additions

1. Extend the read-only audit in phase A to compare integration verdicts, installation evidence, published multiplayer choices, rotation selections, upcoming events and reservations. Record missing or mismatched edition keys without rewriting them.
2. In phase B build the shared resolver and cross-screen tests first, then the Install and Status panels, then Arena and Events. Reuse the existing Events table, planner, manual editor, nightly scheduler and community hosting reconciler. Keep event policy and rental policy separate. Check read-only Admin Viewer behavior across all screens and write endpoints.
3. During phase C compare the next seven nights under both schedulers without publishing, reserving capacity, sending Discord messages or changing RSVPs. Preserve every existing reservation and manually scheduled event. Backfill only unambiguous event hosting modes. Flag ambiguous rows for review. Use independent rollout switches for the event planner and editor readouts. Never run two live schedulers in parallel.
4. Before release, test a ready base, an edition-only game, a Testing game such as Reborn, a non-dedicated multiplayer game, a missing recipe, a failed install, stale health, insufficient capacity and a post-booking failure. Verify successful retests update every surface and do not publish games or add them to paid plans.
5. Test timezone and daylight-saving boundaries, duplicate cron delivery, edit and cancellation races, existing events, reservations, RSVP preservation, read-only users, mobile layout and keyboard navigation. Roll back the affected view or scheduler independently on a regression. Preserve newly created reservations and reconcile any in-flight changes before restoring the prior scheduler.

## 8. Completion criteria

- One edit per game or edition determines all higher-tier availability. A saved removal cannot reappear after a refresh, plan edit or deployment.
- No unexplained public listing versus picker discrepancies. Every unavailable option has a reason and a route to fix it.
- Every existing customer server keeps its previously valid access unless an explicit reviewed change says otherwise. No unintended slot, price, billing, mod or data changes.
- A new supported edition appears for admins automatically, remains unassigned until deliberately added and cannot leak into public sales while in Testing.
- Final handoff includes the before/after comparison, exceptions resolved, verification results and rollback instructions.

- The next event is visible without scrolling through settings. All events are searchable, and every hosted night shows its exact reservation state or an actionable issue.
- Install, Status, VPS tests, Events and Arena agree on technical readiness for the same edition, host and snapshot. Any difference in availability is explained by publication, policy, subscription or capacity.
