# Party audio and screen sharing

Choose **Join voice** in a voice-enabled party. If voice is off, the leader can choose **Enable voice** without connecting anyone. The PlayBound panel joins muted. Expand or collapse the panel while browsing. Choose **Share screen** to select a window or display, or **Watch screen** to receive a teammate’s video. Collapsing stops incoming video. If you are presenting, use **Stop sharing** to end capture. **Leave** disconnects voice and keeps the party together.

The website keeps one same-origin call document in the shared layout across client-side navigation. Closing the tab or reloading ends the call. The launcher mounts the same local files in a sandboxed view inside the initiating window. It has its own temporary Electron session and display picker, separate from Couch Mode. It cannot open another page or access the general launcher bridge. Nucleas supplies the shared media client, gateway and LiveKit service. Joining a party call requires no Nucleas account or external call page.

Scheduled parties and tournaments use their party membership for voice. Standalone events retain their existing Discord flow. The legacy ticket endpoint remains available for older clients.

### Voice controls

Turn on **Push to talk** to use V, or click the current button and press a replacement. Escape cancels. The Windows launcher accepts keyboard keys, right, middle and side mouse buttons, and XInput controller buttons and triggers. Choose **More voice shortcuts** to bind mute or deafen and turn on audio cues. Shortcuts do not consume game input. Pick a button that will not interfere with the game. The web client supports focused keyboard and mouse controls only and releases the mic on blur.

The Windows build compiles the helper with `node scripts/build-voice-buttons.js`. Run that once for a development checkout. Settings live in voice-controls.json under the launcher user data directory. During a connected call the helper checks only configured controls and exits when no longer needed. Assignment of keyboard and mouse buttons happens inside a focused local picker. Only voice actions and binding labels reach the call page. Locking Windows, disconnecting the helper, leaving the call or losing the connection releases push-to-talk. Rejoining starts muted.

## Rollout

1. Follow docs/SHARED_MEDIA.md in RyShoe8/nucleas to prepare the LiveKit server, media gateway and Caddy route on the Nucleas VPS. Register a PlayBound project with camera disabled, premium enabled and three screen slots per room. Give staging a separate project and keys. Verify the production domain against the actual deployment.
2. Deploy the PlayBound server and launcher changes. Set NUCLEAS_MEDIA_KEY and NUCLEAS_MEDIA_CALLBACK_KEY on the PlayBound server only. Match these to the project's key and callbackKey. Each is a different 32-byte random secret encoded as hex. Do not share LiveKit credentials with PlayBound or reuse an existing integration secret.
3. Confirm the callback URL is https://playbound.club/api/integrations/nucleas/media and reaches the route directly without redirects or a login challenge. Both keys enable the new party action. Without them, existing Discord behavior continues.
4. Use two separate accounts to create a voice-enabled party and choose **Join voice**. Verify a free user can talk, mute, deafen, adjust a teammate's volume and share up to 720p30. Verify a Multi Pass member can enable up to 1080p60 and start an additional share. Only the presenter's own active pass unlocks higher quality. Players explicitly choose which screens to watch. Screen sharing sends video only.
5. Confirm a non-member cannot connect, a removed user is disconnected on recheck, only the leader can enable a disabled room and calls never start automatically. Check game launch with the gateway unavailable. Confirm that a gateway failure stays in the panel and never opens Discord. Larger PlayBound parties can exceed the current 20-person voice limit.
6. Set `PLAYBOUND_PARTY_CALLS=0` to pause new embedded connections while keeping existing sessions, leave requests, callbacks and the older ticket endpoint operational. Clear it to resume. To disable both generations, remove the two keys. Existing calls lose their leases when verification stops. Allow the gateway to remove them before shutting it down. Removing the keys also restores the legacy Discord path.

## Boundaries

The new clients send JSON POST requests to `/api/parties/[id]/media/{connect,share,leave}`. The website sends same-origin requests. The launcher main process holds the linked account credentials and makes the authenticated requests. At connect, PlayBound verifies the member, voice setting and personal tier, redeems a one-use ticket server-side and returns a room-scoped LiveKit grant plus an opaque session handle. The handle is bound to the account and party. The gateway owns the live session and periodically rechecks access and tier through the authenticated callback. Enabling a share checks membership again. Stop and leave can clean up even after removal.

Keep grants, callback payloads and session handles out of logs, URLs and storage. Only the authorized document should use the browser microphone or display picker. The website permits same-origin audio and screen capture, subject to browser permissions. Camera use remains disabled.

PlayBound stores no audio or screen capture in party chat. The Nucleas Meetings transcription and AI features are confined to their original application. Media travels through the Nucleas SFU. Room IDs, account IDs, usernames and tiers are used to authorize calls. The SFU is a trusted relay. This implementation does not add end-to-end encryption.

## Client releases and tests

For an SDK update, put the repositories side by side. Install dependencies in the Nucleas root and its media service, then run these commands from the PlayBound root.

```sh
(cd ../nucleas/services/media && npm run build && npm test)
(cd platform && node scripts/sync-media-client.cjs)
(cd launcher && npm run sync:ui)
```

Review the synchronized `platform/public/library-owned/voice/media-v1.mjs` and LiveKit license with the Nucleas client changes. The sync script also accepts the path to the media service directory. Normal PlayBound builds use the checked-in release. Keep the website and packaged launcher on the same release.

Run the following checks with a local LiveKit binary and Chromium. Provide absolute executable paths in `LIVEKIT_BIN` and `CHROMIUM_BIN`. The integration tests use temporary MongoDB and a mock gateway. The browser test runs two simulated players against local LiveKit. The Electron check needs a display and exercises the isolated view with a stubbed API.

```sh
(cd platform && npx vitest run src/lib/playTogether/media.integration.test.ts src/lib/playTogether/mediaConfig.test.ts && npm run typecheck)
export MEDIA_CONSUMER_TEST="$PWD/platform/scripts/party-call-smoke.mjs"
(cd ../nucleas/services/media && npm run test:browser)
(cd launcher && npx electron scripts/check-party-voice.cjs)
```

Before rollout, test the packaged Windows launcher and a real browser on separate networks. Check the chosen capture source, denied permissions, lock and unlock, keyboard and controller bindings, switching games, revocation, reconnects, and that every capture indicator clears on exit. Monitor VPS transfer, packet loss and existing meeting quality during the pilot.
