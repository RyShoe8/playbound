# Native Windows pilot

Private development milestone W1. See [release plan](../../docs/self-hosted-windows-plan.md). This agent is separate from the Electron launcher build. No production enrollment, updates, traffic relay or billing.

## Windows room checks

The Windows service can run one OpenArena room, one Teeworlds room and one DDNet edition room at the same time. It also supports independent TCP lobbies for OpenRA (1234), OpenHV (1255), OpenE2140 (1275), Combined Arms (1295), Tiberian Dawn HD (1315), Romanov’s Vengeance (1335) and Crystallized Nexus (1355). Match settings are managed in the lobby. The DDNet 20.2 server lives in its own directory with its own map files and settings. Forge uses UDP 28460 for DDNet. The Windows Orbit bootstrap permits the owner's IPv4 only. Earlier agents only offer the games they report.

Run `node self-hosted/windows/teeworlds.test.cjs` from the repository root with `DOTNET_ROOT` pointing to the .NET 10 SDK, `PB_TEST_DLL` pointing to the temporary agent DLL and `PB_TEST_BOTH=1`. Stage the checksum-verified game packages in the DLL's adjacent `game` directory first. Use a disposable directory. This check starts local processes on loopback, changes maps and verifies recovery without registering a Windows service.

## Reproduce locally

Use a Windows x64 test machine, .NET 10 SDK, Node and the [local pilot prerequisites](../../launcher/services/selfHosted/README.md) for the isolated database. WSL and SSH are unnecessary for this path. From the repository root in PowerShell run

```powershell
dotnet publish .\self-hosted\windows\PlayBoundPilot.csproj -c Release -o D:\PlayBound\SelfHosted\NativeTest\pilot
Set-Location launcher
.\node_modules\electron\dist\electron.exe .\scripts\local-host-pilot.cjs --native-windows
```

This opens a separate WindowsLauncher development profile. On the test PC the desktop shortcut **PlayBound Windows Server Test** opens this profile. In My servers choose Install and start on a clean installation. The launcher prepares checksum-pinned game files and requests elevation for the locally built unsigned pilot. Approve only a build you trust. Setup registers PlayBoundNativePilot under its own virtual account, copies verified game content to Program Files and starts the service. The service accepts commands on a machine-local named pipe scoped to the enrolling Windows user. No firewall changes.

[OpenArena 0.8.8](https://sourceforge.net/projects/oarena/files/) provides the maps, game data and COPYING. The original oa_ded.exe crashed on this test PC. [OmegA 3.4.2](https://github.com/Bishop-333/OmegA-engine/releases/tag/v3.4.2) runs in dedicated mode with IPv4 loopback on UDP 27969. The local test party is disposable. No invitations are sent. The launcher can close while the service remains active. Disconnect only closes the test session. Stop the game explicitly before choosing Uninstall agent to unregister the service. Game files and state remain on disk.

## Verification

From launcher with the installed service running and no players connected, use

```powershell
$env:PLAYBOUND_NATIVE_LIVE='1'
node --test services/selfHosted/native.test.js services/selfHosted/remote.test.js services/workspaceApi.test.js
$env:PLAYBOUND_NATIVE_TEST='1'
$env:PLAYBOUND_LOCAL_TEST='1'
.\node_modules\.bin\playwright.cmd test local-host.spec.js
```

The live test cycles all seven maps, checks stop/start and restores the starting map. The Electron test changes maps through overlay IPC and the server manager, tests a disposable party and restarts on oa_dm3. Do not run the two live tests concurrently. From platform run Vitest on src/lib/selfHosted without live flags.

## Before widening availability

- Verify signed clean-machine setup from the button, denial, repair, removal, service restart, boot persistence and crash recovery in disposable VMs. The development installer is fixed to the pilot paths and is not an updater.
- Separate the game process identity and supervisor from the agent, implement reliable process-tree recovery, expand structured logs and stage signed updates. Review package licenses and distribution obligations before publishing.
- Replace the disposable gateway and session identity with persistent enrollment and an independent remote job client. Validate external network and account isolation before enabling VPS, public access or remote parties.

## W2 recovery and release checks

The native pilot runs as NT SERVICE\\PlayBoundNativePilot. Repair stages a replacement and verifies game package hashes before stopping the service. It preserves state, replaces only missing or damaged game files plus the host executable, waits for the pipe and saved map, and restores the prior binaries on failed verification. This is a development-only manual operation. Do not run it on an occupied room. Uninstall removes the registration and retains files.

The agent owns a Windows Job Object. An unexpected agent exit clears its game process tree. Windows is configured for restart delays of 5, 15 and 60 seconds followed by no more retries until the failure counter resets. Unexpected game exits are retried up to three times in two minutes. A manual Start clears the pause. The ordinary launcher is never a member of the service job.

### Isolated recovery test

From the repository root on the pilot PC after the initial setup, publish the same sources to an independent directory. This test needs an idle UDP 27968. It uses its own pipe, game files and running map. It intentionally terminates only the child it launched and asks the test agent to simulate game crashes. It does not restart the installed service.

```powershell
dotnet publish .\self-hosted\windows\PlayBoundPilot.csproj -c Release -o D:\PlayBound\SelfHosted\NativeTest\recovery
$env:PLAYBOUND_RECOVERY_TEST='1'
node --test .\self-hosted\windows\recovery.test.cjs
```

### Clean VM acceptance

Use a disposable Windows 11 x64 snapshot without the SDK, Node, WSL or any prior service. Use an explicitly approved signed candidate and the matching packaged setup flow. This pilot's development launcher shortcut is not a distributable installer. Run Verify-Pilot.ps1 with -Agent pointing to the candidate and -ExpectedSigner set independently to the approved signing certificate thumbprint. Repeat with -CheckRunning after each successful start. The verifier does not sign or trust any certificate.

1. Reject the elevation dialog first. Check that no service or machine reservation remains, then retry. Verify the publisher, estimated storage, progress and time to first query.
2. Change to oa_dm4 and close the launcher. Verify the service, external query from the same VM and exactly one child. Sign out, then reboot the disposable VM and verify oa_dm4 before manually reopening PlayBound.
3. Try an invalid archive and an interrupted download. Repair with valid files. In an isolated snapshot simulate failed health verification and confirm rollback. Compare the prior executable digest and map.
4. Stop the room, reboot and confirm it stays stopped. Uninstall and reinstall. Verify owner data remains, no duplicate service is created and no public firewall rule exists.
5. Record OS build, candidate digest, signature, timings and results. Repeat on the planned Windows Server images before enabling VPS enrollment.
