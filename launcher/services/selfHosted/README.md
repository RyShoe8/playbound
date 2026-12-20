# PlayBound Self-Hosted private pilot

## This PC

The desktop test shortcut launches Electron with scripts/local-host-pilot.cjs. It opens My servers in a separate development profile. The installed launcher retains its protocol registration. Requires Node, the launcher and platform development dependencies, a cached MongoDB 8.2.11 test binary, WSL2 x64 and D: storage. The launcher installs a checksum-pinned Ubuntu 24.04 image in PlayBound-Test-Host and the distro OpenArena server. Game traffic uses UDP 27960 on the WSL NAT address. Do not forward ports or publish this instance.

A child process runs platform/scripts/self-hosted-pilot.ts over private IPC using an authenticated disposable loopback MongoDB and synthetic owner. It grants one test seat and creates real Party records in that disposable database only. The test party sends no invitations, reserves no managed slots and ends with this test session. No local enrollment credentials or logs go to the website. Sign-in and normal game downloads in the development launcher still use ordinary PlayBound APIs.

The unprivileged Linux service owns the room, persists running maps and listens on a private socket. The pilot checks its live UDP response, not just the PID. Closing the launcher drops the disposable control session. OpenArena continues in WSL while the computer is on. A Windows shutdown stops the VM. Opening the pilot starts WSL and systemd restores the saved running room. Stop explicitly to clear the saved running state. Disconnect leaves the game up. Repair restarts the agent. Uninstall agent requires stopped rooms and keeps the distro, identity, installed game and saves.

## Local verification

- From platform run Vitest on src/lib/selfHosted. Set PLAYBOUND_LOCAL_TEST=1 only for the installed pilot to use the Linux connector on a live status request. The default integration test uses simulated report data. Site and admin authentication are stubbed in the route tests, with real scoped database queries.
- From launcher run node --test services/selfHosted/remote.test.js services/workspaceApi.test.js. These tests never run SSH.
- With a running idle local server and PLAYBOUND_LOCAL_TEST=1 run Playwright on scripts/smoke/local-host.spec.js. This changes maps and restarts the test game. The overlay calls use the real preload and IPC handlers. Add PLAYBOUND_TEST_REINSTALL=1 to stop the idle room, uninstall the agent, and exercise Install and start from My servers. Test the actual Ctrl+P display separately with a game open.
- With no people connected, node scripts/local-host-maintenance.mjs --test-idle-instance exercises replay, repair, uninstall/reinstall, retained files and agent rollback. It restores the starting map. The test deliberately stages a failing binary in the isolated instance.

## Next gate — external VM, not enabled

The remote adapter targets one explicitly preauthorized VM for private testing. Broad cloud-provider authorization and machine selection are later phases. No public purchase or customer enrollment is enabled by these changes.

1. Deploy the reviewed platform changes for the private pilot. The three API surfaces and the admin grant section require SELF_HOSTED_PRIVATE_TEST=1 on the site. Keep this disabled until the VM test. Only grant a dedicated test account access from Admin → Hosting → Subscriptions. Do not reuse managed slot grants.
2. Request a clean, disposable Ubuntu 24.04 x86-64 VM on Rogly with systemd, sudo, a snapshot and a reachable IPv4 address. Allow outbound HTTPS and Ubuntu repositories. Restrict UDP 27960 to the testers during this test. Do not open a management port. The game is unlisted, not password protected.
3. Configure a trusted local OpenSSH alias and host key for the fresh VM with key authentication and noninteractive sudo. Test profile only. Set PLAYBOUND_PILOT_SSH_ALIAS and PLAYBOUND_PILOT_GAME_IP locally and launch scripts/local-host-pilot.cjs with --private-vps. Sign in as the granted account. Never paste SSH credentials into the launcher. Without this switch the desktop shortcut uses WSL only.
4. Click Connect VPS and start OpenArena once. Check machine registration, game query, Join from another connection, party endpoint and Ctrl+P. Test closing the launcher, powering off the owner PC, provider reboot, gateway outage, reconnect, cancellation and token revocation. Check actual packet reachability separately from agent status. The agent only calls the PlayBound HTTPS endpoint and the local Unix socket. The launcher never supplies raw console commands.
5. Stop the game before disconnecting if it should not remain running. Revoke the test machine and grant, turn off the private flag and restore the disposable VM snapshot when finished. No automatic provider deletion or billing operations.

Remote logs, public listings, unattended cloud provisioning, more games, grants for delegated operators, private game authentication and Stripe activation remain outside the local pilot.
