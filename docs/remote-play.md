# Remote Play and online couch co-op

PlayBound uses [Rubylight 8.3.1](https://github.com/RamazanKara/Rubylight/releases/tag/v8.3.1) on the gaming PC and [Nightjar 8.3.1](https://github.com/RamazanKara/nightjar/releases/tag/v8.3.1) on the receiving PC. These are separate installations. PlayBound no longer captures a screen, sends game audio, opens a game viewer or relays game media. [Phone controllers](couch-mode.md) still use PlayBound input. Party voice and ordinary online multiplayer are independent.

## Windows setup

**Include Remote Play** is selected on the first Windows installer screen. Leave it selected to download and verify Nightjar and Rubylight during installation (up to 130 MB). Nightjar is installed for the initiating Windows account. Windows may ask for administrator approval for Rubylight's service and virtual display and gamepad drivers. This step does not link accounts, grant control or start a stream.

A download failure or a declined driver prompt leaves PlayBound usable. The finish screen tells you which component needs attention. Updates, silent installs, existing PlayBound installations and portable builds skip this step. For a missing receiver, choose **Play remotely**. For a missing host, use **Devices** and **Set up hosting**.

## Play on your other PC

1. Sign in to PlayBound on both Windows PCs. Keep the gaming PC awake with the game and edition installed. In **Devices**, check that streaming is enabled. The website's device permission must allow streaming too.
2. On the gaming PC, open **Devices**, select your receiving PC and choose **Set up hosting**. Approve the download if needed. Rubylight installs as a service alongside existing hosts with display and controller drivers. A second Windows prompt lets PlayBound add its entry to the standard Rubylight library. Finish any first-run console setup and keep PlayBound open.
3. On the receiving PC, choose **Play remotely** on a game or edition. Pick a PC if asked. PlayBound offers to install Nightjar and finds the matching game entry. If these computers have never paired, select the gaming PC in Nightjar and approve the PIN in Rubylight. PlayBound waits up to three minutes and continues automatically. No test game is required.
4. Confirm the first game on the host only if you initiated it from that PC. Later starts use the saved link and open fullscreen. Keep private windows closed and mute notifications. Paired devices can see your display, hear system audio and control the computer.

**Advanced setup** is for custom profiles or an existing hand-created entry. Use the displayed command as the main command for one visible Rubylight application named **PlayBound** running under your regular Windows account. Choose your receiving PC on the host and start **Test pairing**. Within 90 seconds open the entry in Nightjar and confirm the session on the host. Then use **Find paired PCs** on the receiving PC, select the corresponding machines and connect. If you enable controller detection, press a button in Nightjar during pairing and each start so PlayBound can verify a new XInput slot before the game launches.

Remote Play starts installed catalog games and editions. Local custom shortcuts are excluded. A startup gets 45 seconds for the host to claim it and 90 seconds after that to start. PlayBound waits up to 25 seconds for Nightjar to report a displayed picture after the host acknowledges launch. Use **Cancel** during startup.

After an interruption, choose **Reconnect** within one minute or **Leave game running**. An idle Nightjar window can stay open. The original host session and running application must both match. PlayBound never relaunches the game to reconnect. If the stream is gone, check the host PC. **Stop hosting** releases the stream and leaves the game running. To ask a game to exit, save first, then choose **Devices → End game on PC** during verified playback. Windows may need confirmation on the gaming PC. PlayBound skips the close request if it cannot verify the original game process.

Use **Forget link** to remove a PlayBound pairing. Remove the device in Rubylight as well to revoke its independent access. Recheck the pairing after changing the Nightjar executable, Rubylight entry or PlayBound installation path. Other versions require an integration update.

## Invite friends

1. The host starts a local co-op game from the party. Select **Open Rubylight** to go directly to the browser streaming page and follow [Rubylight's browser guest instructions](https://rubylight.de/docs/browser-guests/). In **Stream in the browser**, open **Guests → Open to guests**.
2. Grant only the controls needed, preferably controller-only. Send each friend their own short-lived invitation privately. Never share administrative access, permanent pairing credentials or an invite in a public post.
3. Guests choose **Join online**, paste the complete HTTPS invitation and verify the host address before opening it in their browser. A phone code only pairs a controller. The host manages permissions and ends guest access in Rubylight.

Guests need direct reachability to the host. Restricted networks can prevent play. Rubylight setup manages its own Windows firewall rules. PlayBound does not configure your router. There is no fallback to the former stream. Guest invitations are handled locally and do not pass through the PlayBound session API.

## Release and verification

- Ship the platform and launcher together. Old launchers cannot start Remote Play against the new API. An outdated platform cannot serve the new protocol. Use `PLAYBOUND_NATIVE_STREAMING=off` during maintenance to pause new Remote Play starts. This leaves active streams and independent guest invitations under host control.
- Before enabling starts, run the existing `/api/cron/ensure-indexes` maintenance job or wait for its successful hourly run. Verify both partial unique indexes on `RemotePlaySession` for host reservations and client request keys, plus the expiry index. Production does not automatically create indexes on requests.
- The launcher's setup flow downloads the upstream installers only after user approval. Update sizes, SHA-256 digests and URLs together in `launcher/services/streaming/setup.js`. It supports the x64 host and x64 or ARM64 receiver. A cancelled download is discarded. If Windows is already installing, cancellation stops the remaining steps after the installer finishes. The standard service library helper backs up an existing library and refuses to replace custom commands. Review `launcher/services/streaming/addApplication.ps1` before updating the host version.
- Keep the two upstream applications separate from the PlayBound package. Version checks use local Rubylight server information and the [Nightjar JSON interface](https://github.com/RamazanKara/nightjar/blob/v8.3.1/docs/json-interface.md). A Windows protected per-installation key authenticates the local bridge and device requests. PlayBound never accepts a game command or an arbitrary viewer URL from the remote PC.
- Run `node launcher/scripts/preview-setup.js --render --check-streaming` on Windows with the setup build tools installed. The preview uses the real wizard controls and a simulated success result. It checks the fresh default, opt-out and previous-install paths without launching the vendor installers. Before release, test the actual downloads, Windows approval and service startup on a clean PC. Include an all-users install with a separate administrator account and confirm Nightjar belongs to the initiating user.
- Run `node launcher/scripts/check-native-streaming.cjs` on Windows with launcher dependencies installed. It checks fresh-profile storage, two Electron processes, the authenticated pipe and shutdown. It uses simulated Rubylight process variables and does not launch a game. After building the unsigned Windows packages to `launcher/dist/stream-test`, repeat with `--packaged` and `--portable`. A portable setup must point to the stable portable executable. Copy the command again if the filename changes.
- On two physical PCs, check an installed base game and an edition. Verify picture, audio, controls, cancellation during launch, disconnect, reconnection and a clean exit. Test private guest access on a reachable network, deny a guest, revoke a link, and confirm that an unreachable host cannot silently switch to a relay.
- With **Admin → Connect → Streaming** metrics enabled, compare observed frames, network latency, loss and decode time against Nightjar. A window opening alone does not count as a displayed frame. Verify that disabling collection hides the measurements. Direct browser guests are outside this reporting path.
- If a release has to be reversed, disable new starts and restore the previous compatible platform and launcher together. There is no runtime provider switch.

## Optional playback measurements

While streaming in Nightjar on the receiving PC, run `node launcher/scripts/measure-nightjar.cjs 600` from this checkout for a ten-minute local reading. Use 5–7200 seconds. The command stops its own reader and prints a JSON summary. It does not collect computer names or send results to PlayBound. It rejects a changed computer, game or video profile. Missing readings stay separate from zero.

Start with a steady 1080p60 game on wired LAN, then try Wi-Fi. Record the game, edition, hardware, display and controller settings with each result. Compare repeated trials at the same profile. Check startup at least 20 times and include cancellation, a long session and a disconnected client. A wrong game, duplicate launch, lost save or unintended desktop access is a release blocker. Compare against previously captured baseline readings if available. Network round trip excludes much of the physical input-to-display path. Use external measurement for that latency, frame pacing, drops, A/V sync and visual quality. The status interface alone cannot establish a performance advantage.
