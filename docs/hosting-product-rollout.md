# PlayBound hosting rollout | Arena, Forge and Orbit

Planning document for review. Scope includes web and desktop launcher throughout, with individual game hosting landing pages on the web only. Keep existing paid customers, links, saved worlds, plan IDs and billing intact. No changes to production or purchases during planning.

## 1. The choice customers see

Lead with “What do you want to play?” and a searchable game picker. Offer a second way in for people who already know where they want to host. Use the same three names in marketing, onboarding, receipts, support, My Servers and server details.

| Path | Card copy | Primary action | Customer pays for |
| --- | --- | --- | --- |
| Arena · Hosted by PlayBound | Our servers. Your control panel. Invite your friends. | Pick your games | A PlayBound slot package with hosting included |
| Forge · Your PC or VPS | Bring a spare PC or rent a server. PlayBound handles setup. | Check my hardware | A software license and any hardware or rental they arrange |
| Orbit · Your cloud account | Start small. Grow your servers in your own cloud account. | Explore cloud options | The same software license plus direct provider charges |

Only advertise resizing or adding machines where automated and supported. Provider quotas, game limits and the connected-machine allowance still apply.

Three paths, two billing systems. Choose one product per software license. A Forge license covers self-managed machines and an Orbit license covers Lightsail instances. A rented VPS already in hand fits Forge. Use Orbit for provider account discovery and provisioning. Detect an already linked machine before counting a second seat. Arena and software can coexist. Keep Club membership and general party perks separate, with no implied dedicated compute. Friends do not need a hosting purchase to join, subject to game ownership and access rules.

### Show the limits before checkout

* Arena keeps Basic, Pro and Extreme and the live package prices, regions and tier inheritance. The current running limit is purchased slots divided by eight, rounded up. Show the actual number beside every available size. Example capacities are 4 or 8 slots for one server, 12 or 16 for two, 24 for three and 32 for four. Only show sizes actually on sale. Stopped servers retain settings and release running capacity. Show party reservations separately and never count Party Boost as permanent server capacity.
* Forge and Orbit share the proposed software schedule below. Lead with the machine number. Avoid assigning Arena game restrictions to these packages. The software includes every game compatible with the machine and license. One registered OS instance counts as one machine, including when offline. Stopping a game does not disconnect the machine. Explain seat replacement before disconnecting.
* Show “No fixed server count” and a calculated estimate for the selected workload on software. One machine can run several game servers. A home PC must stay awake and connected. A remote machine keeps running when the launcher closes. Show exactly which machine will host the game.

| Connected machines | Monthly | Annual |
| --- | ---: | ---: |
| 1 | $4.99 | $35 |
| 3 | $9.99 | $70 |
| 10 | $24.99 | $175 |

Bind prices to configured billing records and show total due, interval, currency, renewal and savings. No introductory offer. Example billing copy for an existing one-machine subscriber connecting Orbit is “Software included in your plan. AWS bills you separately.” Display provider estimates, included allowances and possible extras separately from PlayBound’s charge. Never silently create a second subscription.

## 2. My Servers and visual design

Keep /hosting as the public comparison and /hosting/servers as My Servers. Reuse the comparison and planner for visitors and the launcher My Servers empty state. Keep /hosting/basic, /hosting/pro and /hosting/extreme as Arena detail pages. Signed-in owners land on their working dashboard, even when a product is temporarily closed for sale. Give them a compact Plan another server action. Returning owners with a billing issue see their data and recovery action first.

1. Use real game art, the existing PlayBound type scale, dark surfaces, buttons, spacing, dropdowns and focus states. Show a real server panel in context with a short caption. No invented testimonials, fake player counts or simulated prices in production.
2. Above the fold, put the game picker beside “Help me choose” and a small “I know where to host” link. Follow with three equal cards on desktop, stacked on narrow screens. Use an arena, anvil and orbital icon with orange, purple and cyan accents. Keep one consistent primary button style and product names in text. Show who supplies hardware, who pays whom, number of running servers or machines and starting price on each card.
3. Show a real example of splitting slots. Then show searchable supported games and nested editions, a verified control-panel demo and a compact comparison. Cover switching games, party invites, supported private/friends/public access, admin delegation, saves, restores, maps and uploads, updates, console actions, player management, regions, support and the Ctrl+P or Command+P overlay. Derive feature claims by game, OS and path. Say where backups live. Never promise cloud storage by default.
4. In My Servers show running versus allowed, slots allocated versus free, machines connected versus allowed, resource headroom and next action. Group servers by machine with game art, status, players, Join and Manage. Keep existing delegated permissions and overlay actions. Never expose provider billing to a delegated game admin.
5. Keep the launcher and web aligned through shared copy, icons, design tokens, API responses and state fixtures. Render natively in each. Keep the planner keyboard and controller navigable, preserve Back and focus, label errors inline, announce progress, support reduced motion and 200% zoom. Test at 360, 390, 768, 1024 and 1440 px and the smallest launcher window. Use readable body text, 44 px touch targets and no horizontal comparison-table scrolling on phones.

## 3. Server planner

### The interaction

* Start without sign-in. Search by title, alias or edition. Choose the edition only when necessary. For each row show a thumbnail, game, expected players, a simultaneous server quantity defaulting to one, Duplicate and Remove. Support different player counts for the same game. Ask “Will these run at the same time?” Default to yes. For switching, explain how to stop one and load the other.
* Update one result beside the list or below it on mobile. Show the recommended path and package, why it fits, simultaneous servers, slots, estimated hardware, total recurring cost and one next action. Keep alternatives collapsed under Compare. Never force people to select CPU or memory first.
* Ask “Do you already have a computer or server?” only when it changes the result. Offer Check this computer in the launcher with consent, manually entered specifications on both surfaces, and live available resources for already connected hosts. A browser can hand off to the launcher and resume the same selection. Do not infer free system resources from browser device hints.
* Reverse mode answers “What fits on my machine?” Show how many additional copies of a chosen game will fit, which resource runs out first and the effect of changing player count. Allow a reserve for actually playing on the same computer. Use free capacity after current workloads. Do not subtract them twice.
* Preserve selections through login, checkout and launcher handoff using an expiring plan reference. Keep secrets and machine identities out of shared URLs. Requote before checkout and again before starting. Explain changes and ask before accepting a new price.

### Recommendation rules

1. Resolve canonical game, edition, OS, region, recipe version, ownership, tokens, active sales and availability. Distinguish capability, install readiness and temporary stock. Offer no paid path for an unresolved prerequisite. Refuse impossible player counts with the game's actual limit and offer to split only into independent matches.
2. Arena must satisfy both the slot budget and simultaneous server count. Evaluate every enabled package against all selected games, inherited tiers, regional availability, pending plan changes and existing allocations. For sequential games use peak demand, including any always-on servers. For games without enforceable caps use the existing reservation policy, explain the actual idle rule and keep estimated attendance separate from billable slots. Never invent a cap.
3. Example with two eligible four-player games at once. Eight players fit eight slots but two servers require more than eight slots. Recommend 12 if available and eligible, otherwise the next valid size. When alternating, recommend the smallest eligible plan covering four players. Test both using fixtures.
4. Forge first checks already-owned hardware. Orbit first checks existing instances, then compatible available bundles. Place each complete server on one machine. Respect single-core performance, memory, disk, available ports, network, OS and software seats. Never assume two undersized machines can combine to host one world.
5. Prefer an existing eligible subscription with no new spend. Otherwise respect an explicit hosting preference. Default to Arena for someone seeking hands-off hosting, Forge for suitable available hardware and Orbit for customers choosing cloud infrastructure. Show alternatives and explain trade-offs. Compare total costs over the same period. Mark unknown rental, traffic, storage, taxes and electricity costs instead of treating them as zero.
6. Return a versioned quote with per-workload placement, capacity used and remaining, binding limits, estimate confidence, prerequisites, itemized costs, expiry and next action. Share one server-side evaluator with the creation and billing paths. Revalidate allocation atomically on submit. A recommendation never grants permission or reserves resources.

### Hardware data and credibility

Publish a separate “What PlayBound needs on its own” table for each qualified OS and architecture. Include supported OS versions, CPU class and cores, total and available RAM, free disk for the agent and updates, required networking and whether a GPU is required. Show tested minimum and recommended configurations side by side. Then show the additional resources for each game and the combined recommended host. Do not use client gaming specifications or the example Lightsail bundles as server benchmarks.

* Establish clean OS idle and boot baselines, then measure the installed agent at idle, during an update, reconnect and backup. Record OS plus agent once per machine. Test minimum configurations under memory and disk pressure and after reboot. Version and approve separate Ubuntu and Windows baselines before publishing numeric requirements. Keep unqualified systems clearly labeled.
* Extend CommunityServerProfile measurements, keyed by recipe, edition, build, OS, CPU reference, player range, map size and mod preset. Capture idle, start peak, sustained CPU and busiest thread, RAM high-water mark, install size, temporary update and rollback space, save growth, backups, upload bandwidth and simulation health. Record sample size, observed players, date and source. Keep synthetic and real observations distinct. Use normal sessions over time without requiring manual player joins for every catalog entry.
* Estimate each simultaneous workload at its requested player range. Add sustained CPU, RAM and upload, then reserve headroom and account for startup spikes. Initial policy for validation is 20% free steady-state capacity after OS and other workloads, with more for bursty games. Compare against measured peaks and take the higher requirement. Serialize expensive updates when budgeting a single staging area. Disk includes all installed games and retained worlds, even for sequential play. Count shared files once only when actually shared.
* Label results Measured, Estimated or More data needed. Never turn missing observations into zero. Show the highest tested player count and flag extrapolation. Require a documented conservative fallback or withhold exact machine counts and automated cloud purchases. Mark old measurements for review after significant version changes. Keep raw hardware data private and offer manual entry.
* Add baseline coverage, confidence, override reason, measured date and retest controls to existing admin hosting and dedicated testing screens. Reuse integration status. Track prediction versus actual consumption and adjust policies with versioned rollback.

## 4. Production setup

Use the same PlayBound setup shell everywhere. One question at a time, with a visible summary, Back, Cancel, retry and resume. Hide infrastructure details under Advanced. Prefill every safe choice. Skip screens already satisfied. A returning owner with available capacity gets one Start server action. First-time payment, provider consent and OS elevation remain explicit.

| Path | Setup sequence | Ready condition |
| --- | --- | --- |
| Arena | Confirm games and region, reuse or buy a package, choose privacy, start | Game passes its readiness probe and management responds |
| Forge on this PC | Check hardware, choose storage, explain service and firewall, approve signed installer, pair automatically | Background service survives launcher exit, game is ready and network status is visible |
| Forge on a remote VPS | Select existing machine or connect a new one, verify ownership and OS, preview changes, install and pair | Agent reports the expected identity and available resources |
| Orbit | Connect cloud account, select existing compatible instance or create one, review provider cost and permissions, pair automatically | Provider status, agent heartbeat and game probe all pass |

* For the website, use an authenticated handoff to the launcher for local work with a return link and a download fallback. For remote work, support a signed setup link opened on the destination and provider-native provisioning when available. Keep a manual command as an advanced fallback. Never imply an arbitrary unmanaged VPS can be configured remotely without authorization. Do not store root passwords or cloud access keys in PlayBound.
* For Orbit, start with Lightsail. Replace the pilot CLI dependency in the normal flow with approved provider authorization or guided account linking. Only ask people without accounts to visit provider signup. Resume after verification. Identify account and region, show compatible instances first, protect existing workloads and require explicit approval of changes. Never overwrite an existing machine's firewall or delete an imported instance. New instances get an itemized confirmation with ongoing cost and a clear way to terminate.
* Present checking, connecting, downloading, installing, configuring network, starting and checking the server as real job states. Show current task, source, size, publisher, reason, scope and next step before companion software is installed. Use real bytes or indeterminate progress. Avoid terminals and fake percentages. Explain any OS-native prompt immediately beforehand. Show background progress in the launcher status bar and My Servers.
* Persist a job ID and completed checkpoints. Use expiring one-use enrollment, signed artifacts, verified hashes, scoped permissions, outbound management and narrowly scoped game ports. Prevent duplicate purchases and machines on retry. Verify OS support and available disk before large downloads. Install only redistributable content or require the owner's legitimate files. Keep logs and support exports free of secrets.
* Distinguish running locally from reachable online. Diagnose firewalls, sleeping computers, router forwarding, double NAT and provider rules. Offer local play or guided fixes when appropriate. Do not open administration ports or silently add a paid relay. A supported remote host stays running independently of the desktop.
* On failure preserve working servers and saves. Explain what failed, what was changed, whether a cloud resource is still billing and how to repair it. Separate Stop game, Disconnect machine, Cancel subscription and Delete cloud instance. Never infer deletion from timeout. Confirm deletion with the provider and reconcile seats. Explicitly warn about retained charges and irreversible data loss.
* Finish with Join, Invite friends and Manage. Reuse existing permissions, party routing, server panel and overlay for game-specific maps, settings, supported backups, player actions, updates and diagnostics. Show controls only when supported. Confirm privacy enforcement per game before offering private or friends-only modes.

## 5. Game hosting pages | Web only

Expand the existing /hosting/[gameSlug] route. Keep the current canonical URL and reserved paths. Today hostingPageSlugs derives from Arena tier lineups. Replace that coverage rule with the union of supported dedicated profiles for published public games and editions across all three paths. Read the database first. Keep draft and test pages in authenticated previews. Do not change catalog publication status. Include software-only games and games where only an edition supports hosting.

* Show title, real art, the supported edition picker, supported player range, availability by product and a prefilled planner. For edition-only support name the required edition immediately. Give each supported edition a shareable selection on the parent page. Keep pricing and availability contextual to region, player count and OS.
* Add original game-specific PlayBound copy explaining what friends can do together, how to join, which files or ownership are required, actual controls, saves, mods, map management, ports, idle rules and known limitations. Include measured hardware for typical player counts, alternatives and a practical FAQ. Link back to the game and related titles. No boilerplate claims for unsupported features.
* Server-render useful HTML, unique titles, descriptions, canonicals, social art, breadcrumbs and ordinary links from game pages, plan lists and the directory. Update the sitemap and invalidate relevant caches on readiness, pricing, edition or publication changes. Retain temporarily unavailable pages with truthful alternatives. Resolve aliases and avoid duplicate pages for tiers or query strings.
* Add an automatic coverage comparison of eligible canonical slugs, generated pages, sitemap entries and edition options. Report missing, orphaned, duplicate or unpriced entries in existing integration status. An eligible game must have exactly one page. The launcher opens the planner directly with the same selection.

## 6. Delivery order and release gates

| Milestone | Deliverable | Acceptance |
| --- | --- | --- |
| 1. Inventory and contracts | Audit current main against the pilot worktree. Reconcile database games, editions, OS recipes, entitlement limits, prices, panel features and readiness. | Every supported option has a reason for inclusion or exclusion. Existing IDs and saved servers remain usable. |
| 2. Design and fixtures | Shared tokens and copy, responsive My Servers and planner prototypes, empty, active, mixed, error and recovery states. | Review web and launcher side by side. A new user can identify the hardware owner, charges and running limits before clicking Buy. |
| 3. Planner and telemetry | Shared evaluator, baseline schema, measurement ingestion, admin confidence controls and fixture suite. | Test tier inheritance, concurrent versus sequential use, party holds, game caps, missing profiles, multiple machines, pending downgrades, stale quotes and concurrent starts. |
| 4. Arena and game pages | Upgrade existing comparison, My Servers, creation handoff, templated game pages and sitemap. | Every publicly supported game is covered. Quote rules match creation. No inactive product can take payment. |
| 5. Forge | Production installer, Windows and Ubuntu agents, pairing, recovery, shared software seats, management and overlay parity. | Test consent, crash, reboot, interrupted downloads, disk pressure, upgrade, revoke, reassignment and uninstall with retained data. Qualify games per OS. |
| 6. Orbit | Account linking, import, recommended provisioning, billing safeguards, reconciliation and cleanup. | Simulate permission denial, wrong account, quota, timeout, reboot, duplicate submit, failed pairing, deletion and retained resources. Imported machines survive disconnect. |
| 7. Private pilot and launch | Review signed artifacts, clean-machine qualification, observed cloud trial, billing validation, monitored rollout. | Verify cost and teardown, test real access with consent, compare estimates to observations and release each path independently. |

### Operating rules

* Use existing /admin/hosting, /admin/connect/game-servers, integration status and Bugs. Share one capability and eligibility contract between marketing, API, launcher and overlay. Keep Arena allocation logic authoritative, the self-hosted registry authoritative for seats, and customer machines outside PlayBound's managed pool.
* Track planner starts, recommendations, no-match reasons, checkout, connection, installation stage, time to ready, first successful management action, cost discrepancies and cleanup failures. Deduplicate retries. Track provider resources still billing after setup failure. Alert on stuck jobs and repeated capacity mismatches.
* Roll out behind separate flags for comparison, planner, pages, Forge enrollment and Orbit creation. A rollback disables new sales or provisioning without interrupting existing management, recovery or deletion. Keep old links working. Do not run a catalog wave or mutate subscriptions for a branding change.
* Current Lightsail implementation is an offline OpenArena pilot. It does not qualify general cloud support. Continue local fixture and simulated tests only. Hold any potentially billable runner, signing, cloud provisioning, payment or provider trial for explicit approval. No launcher build or deployment is part of this planning task.
