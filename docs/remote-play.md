# Remote Play and online couch co-op

PlayBound uses [Rubylight 8.3.1](https://github.com/RamazanKara/Rubylight/releases/tag/v8.3.1) on the gaming PC and [Nightjar 8.3.1](https://github.com/RamazanKara/nightjar/releases/tag/v8.3.1) on the receiving PC. These are separate installations. PlayBound no longer captures a screen, sends game audio, opens a game viewer or relays game media. [Phone controllers](couch-mode.md) still use PlayBound input. Party voice and ordinary online multiplayer are independent.

## Play on your other PC

1. Open the updated PlayBound launcher on both Windows PCs. Sign in to the same account. Install the game and any selected edition on the gaming PC. Under **Devices**, allow hosting there. A disabled website permission also blocks new starts.
2. Install Rubylight on the gaming PC. In **Devices → Remote Play → Set up the gaming PC**, copy the command. In Rubylight, create one visible application named exactly **PlayBound**. Use the copied command as the main command, with the same Windows user as PlayBound. Leave the launcher running. Use a standard Rubylight port configuration.
3. Install Nightjar on the receiving PC using its standard Windows installation. Pair with the gaming PC in Nightjar. Keep private windows closed and mute notifications. The entire display and system audio may be shared and a paired device may control the computer.
4. On the gaming PC, choose the receiving PC. For games that only recognize a controller at startup, check **Wait for an Xbox-compatible controller**. With that option on, press a button in Nightjar during pairing and each start. PlayBound waits for exactly one new XInput slot. Select **Test pairing**. Within 90 seconds, start **PlayBound** in Nightjar on the receiving PC. Confirm the test on the host only if you started it and recognize the session. Close Nightjar after the test.
5. On the receiving PC, open **Devices → Remote Play → Set up the receiving PC**. Choose the gaming PC, **Find paired PCs**, select the same gaming PC from Nightjar and **Connect**. Repeat for any other trusted pair.
6. Close other Nightjar windows. In PlayBound open the game or edition and choose **Play remotely**. Nightjar opens fullscreen using its own codec, bitrate, audio and display preferences. The launcher asks the host to start the installed game once the paired entry connects.

Remote Play starts installed catalog games and editions. Local custom shortcuts are excluded. A startup gets 45 seconds for the host to claim it and 90 seconds after that to start. PlayBound waits up to 25 seconds for Nightjar to report a displayed picture after the host acknowledges launch. Use **Cancel** during startup.

After an interruption, choose **Reconnect** within one minute or **Leave game running**. Close any remaining Nightjar windows before reconnecting. The original host session and running application must both match. PlayBound never relaunches the game to reconnect. If the stream is gone, check the host PC. **Stop hosting** releases the stream and leaves the game running. To ask a game to exit, save first, then choose **Devices → End game on PC** during verified playback. Windows may need confirmation on the gaming PC. PlayBound skips the close request if it cannot verify the original game process.

Use **Forget link** to remove a PlayBound pairing. Remove the device in Rubylight as well to revoke its independent access. Recheck the pairing after changing the Nightjar executable, Rubylight entry or PlayBound installation path. Other versions require an integration update.

## Invite friends

1. The host starts a local co-op game from the party. Select **Open Rubylight** and follow [Rubylight's browser guest instructions](https://rubylight.de/docs/browser-guests/). In **Stream in the browser**, open **Guests → Open to guests**.
2. Grant only the controls needed, preferably controller-only. Send each friend their own short-lived invitation privately. Never share administrative access, permanent pairing credentials or an invite in a public post.
3. Guests choose **Join online**, paste the complete HTTPS invitation and verify the host address before opening it in their browser. A phone code only pairs a controller. The host manages permissions and ends guest access in Rubylight.

Guests need direct reachability to the host. Restricted networks can prevent play. PlayBound does not change firewall or router settings. There is no fallback to the former stream. Guest invitations are handled locally and do not pass through the PlayBound session API.

## Release and verification

- Ship the platform and launcher together. Old launchers cannot start Remote Play against the new API. An outdated platform cannot serve the new protocol. Use `PLAYBOUND_NATIVE_STREAMING=off` during maintenance to pause new Remote Play starts. This leaves active streams and independent guest invitations under host control.
- Before enabling starts, run the existing `/api/cron/ensure-indexes` maintenance job or wait for its successful hourly run. Verify both partial unique indexes on `RemotePlaySession` for host reservations and client request keys, plus the expiry index. Production does not automatically create indexes on requests.
- Keep the two upstream applications separate from the PlayBound package. Version checks use local Rubylight server information and the [Nightjar JSON interface](https://github.com/RamazanKara/nightjar/blob/v8.3.1/docs/json-interface.md). A Windows protected per-installation key authenticates the local bridge and device requests. PlayBound never accepts a game command or an arbitrary viewer URL from the remote PC.
- Run `node launcher/scripts/check-native-streaming.cjs` on Windows with launcher dependencies installed. It checks fresh-profile storage, two Electron processes, the authenticated pipe and shutdown. It uses simulated Rubylight process variables and does not launch a game. After building the unsigned Windows packages to `launcher/dist/stream-test`, repeat with `--packaged` and `--portable`. A portable setup must point to the stable portable executable. Copy the command again if the filename changes.
- On two physical PCs, check an installed base game and an edition. Verify picture, audio, controls, cancellation during launch, disconnect, reconnection and a clean exit. Test private guest access on a reachable network, deny a guest, revoke a link, and confirm that an unreachable host cannot silently switch to a relay.
- With **Admin → Connect → Streaming** metrics enabled, compare observed frames, network latency, loss and decode time against Nightjar. A window opening alone does not count as a displayed frame. Verify that disabling collection hides the measurements. Direct browser guests are outside this reporting path.
- If a release has to be reversed, disable new starts and restore the previous compatible platform and launcher together. There is no runtime provider switch.

## Optional playback measurements

While streaming in Nightjar on the receiving PC, run `node launcher/scripts/measure-nightjar.cjs 600` from this checkout for a ten-minute local reading. Use 5–7200 seconds. The command stops its own reader and prints a JSON summary. It does not collect computer names or send results to PlayBound. It rejects a changed computer, game or video profile. Missing readings stay separate from zero.

Start with a steady 1080p60 game on wired LAN, then try Wi-Fi. Record the game, edition, hardware, display and controller settings with each result. Compare repeated trials at the same profile. Check startup at least 20 times and include cancellation, a long session and a disconnected client. A wrong game, duplicate launch, lost save or unintended desktop access is a release blocker. Compare against previously captured baseline readings if available. Network round trip excludes much of the physical input-to-display path. Use external measurement for that latency, frame pacing, drops, A/V sync and visual quality. The status interface alone cannot establish a performance advantage.
