# Native Windows hosting for PlayBound Self-Hosted

Proposed implementation, December 19, 2026. Companion to the [Self-Hosted product plan](self-hosted-implementation-plan.md) and [pilot runbook](../launcher/services/selfHosted/README.md). This work can start on a Windows PC independently of the Rogly Ubuntu test. Keep the Ubuntu path and all managed hosting behavior intact.

## What the owner sees

In **My servers > Add location**, offer **This PC**, **Existing server** and, only for supported providers, **Cloud account**. Show the machine name, OS, space available, game compatibility, expected download and network exposure. Default to an available drive with sufficient space and let the owner change it. Keep advanced settings collapsed. A single Install and connect action starts local setup. Windows may request administrator approval. Show the PlayBound publisher and the expected prompt beforehand. Never promise a silent install.

| Path | First-time workflow | After setup |
|---|---|---|
| This PC | Choose the game, approve setup, follow progress in PlayBound. No terminal, manual service creation, WSL, separate runtime install or local dashboard. | Launcher may close. Sleep, shutdown and loss of connectivity interrupt access. Resume requested rooms on boot. |
| Existing Windows VPS | Owner downloads a signed, generic installer on that server. It shows a short-lived pairing code and machine details. Confirm the same code in the signed-in launcher. Provide an unattended package for supported provisioning tools. | The VPS runs independently of the owner's PC. No permanent RDP, SSH or cloud credentials in PlayBound. |
| Integrated cloud account | Approve provider access, choose existing machine or create one, confirm region, size, recurring cost and exposure. Use the provider's supported machine agent or startup mechanism. | Check prerequisites, provision and pair once. Disconnecting PlayBound never deletes a VM or stops provider billing. |

Existing VPSs without a provider integration require someone with administrator rights to run setup once. Do not label these as remote one-click deployments. No separate account, subscriptions or Windows surcharge. Use the existing software-only limits across Ubuntu and Windows combined.

| Registered OS instances | Monthly USD | Annual USD |
|---|---:|---:|
| 1 | $4.99 | $35 |
| 3 | $9.99 | $70 |
| 10 | $24.99 | $175 |

One instance can run multiple rooms subject to available resources, engine limits and licenses. Offline machines remain counted until disconnected. A repaired installation keeps its identity. Replacing a machine revokes the previous registration atomically. No managed slots, hosted backups, game licenses or unlimited relay bandwidth included.

## Scope and current boundaries

- First test Windows 11 x64, then Windows Server 2022 and 2025 x64 on clean VMs. Verify Desktop Experience and Server Core independently. Only list combinations that pass. Defer ARM64, older builds, desktop-only games and games requiring interactive sign-in until qualified.
- Today [windows.mjs](../launcher/services/selfHosted/windows.mjs) provisions a WSL Ubuntu test instance. [agent.py](../launcher/services/selfHosted/agent.py) uses Linux process control. The [registry](../platform/src/lib/selfHosted/registry.ts) already has owner grants, enrollment, polling and job completion, with OpenArena-specific operations and maps. The local gateway and disposable database end with the pilot session. They cannot provide independent remote management.
- Build a Windows agent against the same versioned API. Leave Linux on its current protocol until both implementations pass the same contract tests. Preserve the private test flag, add independent native Windows enrollment, per-game and rollout switches, and default them off. No production Stripe, customer records or managed VPS changes in the pilot.
- Keep using the launcher, existing server panel, Ctrl+P overlay, party flow, Admin Hosting and Integration Status. A local recovery utility is for maintenance only. No second management UI.

## Work packages in execution order

### 1. Define the shared contract and capture the baseline

Platform and launcher. Before modifying the registry, run existing registry, gateway, remote adapter, workspace and managed party tests. Capture an Ubuntu OpenArena start, map change, status and stop as contract fixtures. Preserve compatibility with agents that omit new fields.

- Add platform, architecture, OS build, agent and protocol versions, capability list, recipe revisions, resource snapshot and endpoint check results. Separate machine, game installation and room identity. Bind jobs to the authenticated subscription, machine and room. Keep managed capacity, rotation and billing on the existing managed route.
- Start with the current five operations. Extend by versioned, strictly validated operations for install, repair, update, backup, restore, maps, player administration and diagnostics. Commands specify approved IDs and typed parameters. Resolve them against the installed recipe. Reject unknown actions, shell fragments, arbitrary URLs, cross-room paths and expired commands.
- Track job expiry, idempotency key, lease, desired state revision and applied result. Persist a local journal before side effects. A polling retry after a lost acknowledgement must find the existing room. Prevent stale starts after a later stop. Bound poll retries with backoff and jitter. Send health changes and small heartbeats, stream logs only while viewed.
- Support owner-only pairing, replacement, billing and revocation. Enforce delegated rights by machine and room on the server. Respect Admin Viewer read-only restrictions. Test duplicate registration and two requests racing for the last seat.

**Exit** Both agent fixtures work through the same UI. A disconnected customer machine never silently uses managed compute.

### 2. Build the smallest native Windows server

Proposed new directory `self-hosted/windows/`. Use a self-contained x64 .NET 10 LTS Worker Service with a separate room supervisor. Prototype on a local test account with loopback-only enrollment and disposable data. Do not install anything on the user's machine during planning.

- Register an automatic Windows service with restart recovery. Run under a restricted service identity. Keep installation, upgrades and narrow firewall changes in a separate privileged installer component. Separate management credentials from game processes using restricted game identities and directory permissions. Never run game code as administrator. No dependence on a signed-in desktop, mapped drives or Electron.
- Put signed executables in Program Files, restricted identity and journal in ProgramData and game data on the selected local volume. Separate immutable releases, per-room config, worlds, logs, temporary downloads and backups. Use Windows-protected credential storage scoped to the service. Limit local IPC to authorized identities through secured named pipes. Do not expose a management listener.
- The supervisor owns process trees using Windows Job Objects. Persist the desired state and verify process identity, room and endpoint before reattaching. A controller update or gateway outage leaves the supervisor running. Recover from supervisor failure without duplicate processes. Bound crash loops and show the last actionable error. Save and stop gracefully on explicit stop or OS shutdown. Never restart a room the owner stopped.
- Prove one Windows OpenArena dedicated process on an isolated port. Verify the Windows executable, permitted distribution source, checksums, working directory, maps and headless operation under the service identity first. Use supported console input or local authenticated game controls. Confirm a real UDP query and returned map after start and map changes. If unavailable, surface the exact blocker before expanding the catalog.

**Exit** Start, query, change map, restart and stop in the existing panel and overlay. Close launcher, sign out, reopen and reconnect without a second process. Test reboot on a disposable VM. No WSL or Ubuntu dependency.

### 3. Deliver installation, enrollment and recovery

- Package a signed bootstrapper and signed service installer. Use a separate Windows host product ID, update manifest, release channel and version from the launcher. Reuse [Windows signing procedures](windows-code-signing.md). Verify publisher, package digest, architecture and signed manifest before installation. Test signatures on a clean machine. Unsigned development packages stay isolated.
- Preflight OS, rights, endpoint connectivity, conflicting services, ports, writable local NTFS volume and free space for downloads, extraction, current installation, rollback and safety reserve. Show requirements and the failed prerequisite in plain language. Never silently disable antivirus, change execution policy or take over existing installs.
- Local pairing uses an owner-approved one-time enrollment via protected IPC. For remote interactive setup add a pending-device flow to the registry. The agent generates a device secret, requests a short-lived display code and waits for owner confirmation. Rate-limit attempts, show machine identity, bind the result to that device, consume once and expire abandoned seats. Never pass credentials in installer URLs, clipboard commands, process arguments or logs.
- Show Checking PC, Installing service, Connecting, Downloading game, Starting server and Checking reachability in the launcher status bar and server detail. Include bytes, current action, cancel, retry and repair. Persist progress through launcher restarts. If approval is declined, clear pending status. If setup fails, undo only that attempt's changes and free its reservation.
- Provide repair, disconnect, stop, export and uninstall separately. Disconnect revokes management while leaving local files and processes intact. Provide signed local stop/export tools without account access. Require stopped rooms before removing the service. Keep worlds and backups by default. Remove only owned rules and files. Require explicit confirmation for permanent data removal.

**Exit** A new user succeeds without a terminal. Test denied elevation, existing installation, expired pairing, network interruption, reboot mid-install, full disk, repair and uninstall/reinstall. No duplicate seat, lost world or orphaned firewall rule.

### 4. Make network access understandable

- Outbound HTTPS carries only management traffic. Game traffic goes directly to the host or through a supported private network. Show separate states for agent connected, game responding locally, reachable from LAN, reachable over PlayBound Connect and reachable from the internet. Show last check, endpoint scope and reason for failure. An agent heartbeat never qualifies a server for listing.
- Default the local pilot to unlisted, restricted access. Reserve game, query and auxiliary ports atomically per machine and protocol. Reject port conflicts before launch. Create narrowly scoped Windows Firewall rules tied to the verified program, ports, network profile and allowed sources, after approval. Track rule ownership across upgrades. Check provider firewall separately. Never open a public console or RCON endpoint.
- Home PC users get a private party option when the Windows host can participate in PlayBound Connect independently of the launcher. Test the service-owned peer, membership changes, restart and cleanup before offering it. Detect likely double NAT or carrier NAT and offer the private route when possible. For public access, verify external TCP/UDP reachability with an independent protocol-aware probe. Explain router forwarding if needed. No automatic router changes or promised universal reachability.
- Public listing requires opt-in and a verified reachable game endpoint. Private servers require game-enforced authentication. Friends-only requires verified membership plus an enforceable private route or automated game credential. Hide inaccessible options with a reason. Unlisted alone is not private. Suppress stale endpoints when a machine goes offline or changes IP.

**Exit** Test a LAN-only PC, blocked provider port, changing IP, unreachable NAT, private party and a public VPS. Never show a working public Join action for a known blocked route.

### 5. Reuse game management and qualify the catalog

Inventory [dedicated recipes](../platform/game-host/dedicatedRecipes.js) and [runtime recipes](../platform/game-host/recipes.js). Produce one row per game and edition, including unpublished integrations for admin testing. Record Windows source, version discovery, executable, architecture, dependencies, license or token needs, arguments, working directory, ports, query type, control method, maps, saves, updates and evidence. Do not infer Windows support from a Windows game client or a successful Linux server.

| Candidate order | What to prove |
|---|---|
| OpenArena | End-to-end service, maps, query and party endpoint |
| Teeworlds | Two rooms on one machine, independent ports and controls |
| Luanti and Terraria | Persistent worlds, backup before update, restore and rollback |
| OpenRA and supported editions | Edition-specific packages, maps, settings and capacity handling |
| RVGL | Coordinator controls and party leader permissions, if headless operation passes |
| TF2 and larger SteamCMD games | Dependency setup, token isolation, disk preflight, upstream update and recovery |

These are validation candidates. Enable a game only after its Windows recipe passes. Track unsupported titles and precise blockers in Integration Status. Continue with the remaining catalog in batches grouped by installer and server control method.

- Add OS-specific recipe variants and declarative overrides for editions. Avoid per-game branches in the launcher. Use approved Windows packages, SteamCMD or authorized local assets. Verify downloads, reject unsafe extraction paths and links, preserve owner files and request game-specific licenses or tokens only when necessary.
- In the server panel and Ctrl+P, use a single capability response for start/stop, maps and rotation, validated uploads, player list and moderation, settings, backups and restore, updates and bounded logs. Include descriptions and structured parameter pickers. Never expose raw shell execution. Hide unsupported commands. Lock destructive actions to permitted roles with confirmation.
- Add a machine picker to server creation. Filter by qualified recipe, compatible edition and permissions. Show prerequisite and space failures before provisioning. Enforce game maximums and host budgets. Bind parties to the chosen machine and edition, clean up temporary rooms and revoke temporary access on exit. Never take over a persistent room or fall back to paid hosting.
- Stage updates beside the live build, check remaining disk, retain one known-good release, back up mutable data, defer disruptive maintenance while players are active and verify the actual game protocol before promotion. Keep an independent agent rollback path. Never clean user worlds as a disk recovery strategy. Backups on the same machine do not protect against disk loss. Offer export.

**Exit** Automated install, query, operations, restart, upgrade, rollback and uninstall checks pass per enabled recipe. Verify access controls and panel/overlay parity. Use independent network tests per transport. Do not require a human multiplayer session for every game.

### 6. Remote rollout and commercial readiness

- Replace the local pilot IPC dependency for remote machines with the authenticated platform job path. Test in staging on a disposable Windows Server VM with a snapshot. Pair by approved installer. Turn off the owner's PC, check the server externally, reboot the VPS, reconnect from another client and verify no duplicate job. Separately rerun the Ubuntu pilot and external Rogly gate.
- Add one cloud provider after confirming supported Windows images, service permissions, setup mechanism and costs. Use scoped authorization, deployment IDs and short-lived enrollment. Separate actions to connect, create, stop and destroy. Show provider charges including Windows licensing before creation. Recover from partial setup without creating a second VM. Clean up only approved, deployment-owned resources.
- Use existing Self-Hosted grants first. Before sale, test all six Stripe price mappings, mixed-OS seat limits, replacement, renewal, downgrade, cancellation, failed payment, restored access and coexistence with managed hosting. On expiry remove platform controls, public listings and party access. Do not erase customer files, stop owner processes or leave private credentials available to former admins.
- Capture redacted installation stage, OS build, agent version, recipe version, job latency, probe result, disk failure, crash recovery and rollback in existing Bugs and Hosting diagnostics. Exclude tokens, account paths, command lines and raw logs. Give support a reviewed, opt-in diagnostic export. Track gateway bandwidth, download costs, support load and reliability by OS.
- Independently gate Windows pairing, agent updates, recipe publication, Connect, public listing, provider provisioning and sales. Canary on internal machines, then invited owners, then gradual release. Pause rollout for data loss, credential leakage, cross-account access, duplicated charges or repeated failed upgrades. Roll back the affected component without stopping healthy rooms.

## Verification and release sequence

| Gate | Required evidence before advancing |
|---|---|
| W0 | Existing Ubuntu and managed regression results recorded. Windows recipe source and licensing verified. Contract fixtures and isolated test paths reviewed. |
| W1 | On this PC, an isolated native OpenArena service responds to game queries, maps change, party endpoint resolves and the launcher can close. No changes to production, existing WSL distributions or unrelated firewall rules. |
| W2 | Clean Windows 11 VM passes signed setup, declined approval, repair, service restart, reboot, offline recovery and uninstall with retained data. Confirm no dev tools installed. |
| W3 | Separate Windows Server images pass the external management and reachability tests. Record exact supported OS and hosting combinations. Test mixed Windows and Ubuntu ownership. |
| W4 | Invited beta passes role isolation, concurrency, per-recipe checks, map and world recovery, Stripe test lifecycle, and UI parity. Publish compatibility and troubleshooting guidance. |
| W5 | Enable only qualified configurations. Monitor canaries through an agent and game update cycle before broader sales. Enable each provider connector separately after its billing and cleanup tests. |

Start with W0 and W1. Use a dedicated test location on D: after checking available space. Choose unused ports to coexist with the Ubuntu pilot. Keep the real launcher profile and production services untouched. Log out and reboot only in a disposable environment or at an owner-approved time. With no remote Windows VM available, stop release qualification at W2 and keep remote Windows support private.

## Engineering references

- [Microsoft Worker Services on Windows](https://learn.microsoft.com/en-us/dotnet/core/extensions/windows-service)
- [Windows service account security context](https://learn.microsoft.com/en-us/windows/win32/services/service-user-accounts)
- [Windows Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)
- [Windows Firewall rule guidance](https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/rules)
