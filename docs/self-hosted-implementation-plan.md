# PlayBound Self-Hosted implementation plan

Local pilot · December 19, 2026 · baseline cbceb9c1

See the [pilot runbook](../launcher/services/selfHosted/README.md) for the isolated local test and the Stage B prerequisites. External deployment and billing remain disabled.

## Product decisions

Sell software management per connected machine. Customers supply computing power, network access, storage and game licenses. Keep Basic, Pro and Extreme as separate managed hosting plans. The prices below are permanent USD prices for new and renewing customers. No introductory offer, founder status or automatic price increase.

| Connected machines | Monthly | Annual | Savings against 12 monthly payments |
|---|---:|---:|---:|
| 1 | $4.99 | $35 | 41.5% |
| 3 | $9.99 | $70 | 41.6% |
| 10 | $24.99 | $175 | 41.6% |

Annual prices follow the monthly price ratios rounded to whole dollars. One customer machine means one registered OS instance, physical or virtual. Count offline machines until explicitly disconnected. Allow replacement without double billing. No PlayBound player or instance quotas on customer hardware. Enforce engine limits, host resources and game-specific prerequisites. Include every compatible dedicated game and edition across managed tiers. Self-Hosted alone never grants managed compute, Party Boost capacity, paid game files, unlimited traffic relays or hosted backups.

Proposed defaults for review: one 14-day trial per verified account, one machine, no card, no automatic charge. Start on first successful pairing. Require explicit checkout to continue. Allow one managed subscription and one Self-Hosted subscription per owner. Keep support inside the existing hosting support flow. PlayBound supports the agent, recipes and platform. Customers manage their OS, infrastructure bill, firewall and backup storage.

## 1. Separate machine access from managed slots

- Start with sales off and access by admin grant only. Add independent switches for enrollment, party hosting, public listings, trial and checkout. Capture managed checkout, server lifecycle and party behavior in regression tests before changing routing.
- Add a separate self-hosted entitlement with owner, delegated admins, source, status, machine allowance, interval, period dates, trial history and billing references. Preserve DedicatedSubscription, regional inventory, reservations and slot accounting for managed hosting. Share entitlement checks through a typed hosting context with explicit product and subscription ID.
- Audit dedicatedHosting/checkout.ts, admins.ts, access.ts, view.ts, billing events, reconciliation, support, server actions and party routes. Replace implicit owner/latest lookup for shared operations. Resolve owner and machine using authenticated membership and stored server bindings. Bind invitations to the intended subscription. Keep billing, machine registration, replacement and revocation owner-only. Respect site Admin Viewer restrictions.
- Add a machine registry with immutable ID, subscription, public identity, display name, platform, version, health, last contact, resources, validated game endpoints, port range and capabilities. Reserve a machine slot atomically at enrollment. Enforce uniqueness and clean expired reservations. Bind each server and temporary party room to one machine.
- Keep existing managed server records on their existing route. No fallback from a missing customer machine to the PlayBound VPS. Exclude customer machines from community rotation, managed capacity calculations, internal maintenance and company file distribution jobs.

Acceptance: concurrent attempts for the last machine slot admit one machine. A customer with both products can manage each independently. Revoked admins and unrelated users cannot read logs, issue commands or access files through any surface.

## 2. Build the connection and installer

- Introduce a host transport interface around platform/src/lib/gameHost/client.ts. Keep the existing managed path. Add a separate always-on gateway for outgoing agent connections from customer machines. Website functions authorize requests and enqueue scoped jobs. Do not hold a web request open for a long install.
- Generate a single-use enrollment code with a short expiry. Bind a locally generated machine identity after owner approval. Expire unused codes, rotate credentials and reject revoked or duplicated identities. Keep secrets out of command history, logs, cloud-init output and support exports. Never copy the production GAME_HOST_SECRET, database or archive credentials to customer machines.
- Allow only typed operations on approved recipes and machine-owned files. Separate privileged installation from the restricted runtime. No arbitrary remote shell or customer-supplied management URL. Limit file paths, uploads, command arguments, log size and request rates. Treat all machine reports as untrusted. Audit actor, target, operation and result.
- Persist job IDs, expiry, expected state, progress and outcomes. Retry safely after outages without launching twice. Expire stale commands, resync running processes after restart and show last contact. Keep running games online if the gateway is unavailable. Send lightweight heartbeats and changes, subscribe to detailed statistics and bounded logs only while viewed.
- Extract a minimal bootstrap from platform/game-host/install.sh. Start with clean Ubuntu 24.04 x86-64 with administrator access and systemd. Verify signed artifacts before execution. Detect architecture, ports, existing installations, disk and memory. Preview changes before approval. Install only the agent and dependencies needed for selected games. No blanket firewall changes or preinstalled game collection.
- Provide one terminal command for existing hosts plus account confirmation. Show progress and actionable errors in the dashboard. Support repair, reboot recovery, staged agent updates with rollback, disconnect and uninstall while preserving customer data by default.

Acceptance: pair a clean machine, start OpenArena, inspect logs, change map, stop and restart using PlayBound. Repeat installation without duplicates. Simulate lost connectivity, invalid credentials, interrupted update and low disk. Verify a working rollback.

## 3. Integrate the customer experience

- Add a Self-Hosted option on /hosting with a monthly/annual selector, all three machine allowances, effective annual savings and clear hardware requirements. Keep the existing /hosting/servers dashboard. Show machine health, resources, connection problems and Connect machine. Default to the only eligible machine. Require explicit selection when multiple machines qualify.
- Add a Self-Hosted section inside /admin/hosting with grants, machines, subscriptions, health, version, recent failures, revoke and support links. Reuse existing subscriptions, billing and support UI. Redact sensitive logs. Keep public purchase controls hidden during testing.
- Derive game and edition choices from the shared dedicated integration catalog. Separate recipe support from installation on our own VPS. Filter by published status, verified customer-host compatibility, architecture, distribution permissions, dependencies and available resources. Show why blocked entries cannot start. Require customer-owned files, tokens or EULA acceptance when applicable. No transfer of PlayBound-owned game data or credentials.
- Reuse the server panel and Ctrl+P overlay with one capability definition per recipe. Support lifecycle, player administration, map selection and uploads, commands with descriptions, configuration, logs, updates, local backups and restore where supported. Keep per-instance saves and ports separate. Include backup retention and update staging in disk checks.
- In parties offer an authorized existing server or a temporary one on a selected machine. Resolve the exact game and edition, confirm readiness, hand off join details and tear down only temporary rooms on party end. Persistent servers survive. Preserve existing public, managed, Virtual LAN and couch options.
- Verify TCP/UDP reachability for the selected game separately from agent connectivity. Explain cloud firewall and NAT fixes. Game traffic goes directly to the customer machine. Offer public listings only by opt-in with verified endpoint ownership and reachability. Keep private and friends-only servers out of public feeds. Use the existing authorized join flow only where the game can enforce access. Never silently downgrade privacy.

Acceptance: invite a friend to the right edition, administer it from the web and overlay, run two isolated rooms, restore one world and switch games. Test unsupported commands, offline states, membership removal and denied joins. Confirm managed usage and billing do not change.

## 4. Billing and lifecycle

- Create three distinct Stripe products or machine packages with six recurring price IDs in test mode first. Configure monthly cents 499, 999, 2499 and annual cents 3500, 7000, 17500. Use a separate price mapping from managed slot packages. Display total due and renewal interval. Validate plans server-side.
- Extend checkout, webhook handling, reconciliation and billing diagnostics with explicit product routing, duplicate event protection and out-of-order event recovery. Keep trial and manual grants independent of Stripe. Test subscription coexistence, simultaneous checkout, refunds, failed payment and restoration.
- Proposed changes: upgrades take effect after confirmed payment with a visible prorated quote. Schedule downgrades and interval changes for renewal. Ask owners which machines to retain, show the default selection in advance and notify them before enforcement. Excess machines lose remote management only.
- Use existing payment grace rules where appropriate. On expiry stop platform management, new jobs, listings and party access. Retain customer files and local processes. Provide local control and export instructions before pairing and on cancellation. Revocation must not erase a machine. Explain that cloud provider charges continue independently.
- Measure gateway connections, database operations, outbound bytes, archive traffic, log volume, trial abuse and support time per active machine. Estimate contribution per plan before opening sales. No unmetered relay or storage commitments.

## 5. Test and release sequence

| Stage | Environment and work | Exit condition |
|---|---|---|
| A | Local isolated WSL2 Ubuntu 24.04 on D:, separate staging DB, gateway and test account. Preserve existing distros. Start with simulated agents for concurrency. | One-command pairing, OpenArena management, repair and uninstall pass. Simulate all three machine limits and cross-account isolation. |
| B | Ask Kevin for one disposable Ubuntu 24.04 x86-64 Rogly VM with sudo, public IP, inbound game TCP/UDP rules, outbound HTTPS, reboot and snapshot access. Aim for 4 vCPU, 8 GB RAM, 80 GB disk for lightweight tests. | Fresh external install, independent client join, reboot, firewall diagnostics, disconnect, reconnect and rollback verified. No rented VPS needed. |
| C | Private beta via admin grants and Stripe test mode. Exercise OpenRA editions, Luanti world recovery, RVGL overlay, Teeworlds concurrency and Terraria persistence. Test TF2 separately with adequate staging disk. | Record capability results by recipe. Verify billing lifecycle, managed regression suite, customer isolation, update rollback and telemetry redaction. No per-game real-player join requirement. |
| D | Enable customer enrollment gradually, then checkout and trials after review. Monitor installation success, errors, resource costs and support volume. | Disable new sales/enrollment or roll back agent releases independently without stopping games. |
| E | Add a cloud-init template using the same enrollment flow. Test on Rogly if supported. Then add provider-specific deployment starting with one provider, expanding by demand. | User confirms region, VM size, firewall and recurring provider cost. Provision once, show partial failures and clean up only resources created for that deployment with approval. |

Later compatibility: validate Debian and other Ubuntu releases, then Windows and home hosting. Test private networking separately. Advertise one-click provisioning only for integrated providers. Unknown existing VPSs require a privileged setup step. Standard web hosting without OS access is outside scope.

## First implementation milestone

Admin grants one machine → owner connects a clean local Ubuntu instance → installs OpenArena from My servers in the launcher → changes the map → starts a party → disconnects and reconnects without duplicating the room. Advance to Kevin's VM for the external network test. Keep production servers and Stripe live mode untouched throughout this milestone.
