# Party audio and screen sharing

PlayBound uses the shared Nucleas call page at https://browser.nucleas.app/media/. On Windows it opens in a sandboxed call window with a separate screen picker. Other platforms use the browser. Closing the call leaves voice without closing PlayBound.

### Voice controls

Choose **Voice & screen share** in the party. Turn on **Push to talk** to use V, or click the current button and press a replacement. Escape cancels. The Windows launcher accepts keyboard keys, right, middle and side mouse buttons, and XInput controller buttons and triggers. Choose **More voice shortcuts** to bind mute or deafen and turn on audio cues. Shortcuts do not consume game input. Pick a button that will not interfere with the game. The browser supports focused keyboard and mouse controls only and releases the mic on blur.

The Windows build compiles the helper with `node scripts/build-voice-buttons.js`. Run that once for a development checkout. Settings live in voice-controls.json under the launcher user data directory. During a connected call the helper checks only configured controls and exits when no longer needed. Assignment of keyboard and mouse buttons happens inside a focused local picker. Only voice actions and binding labels reach the call page. Locking Windows, disconnecting the helper, leaving the call or losing the connection releases push-to-talk. Rejoining starts muted.

## Rollout

1. Follow docs/SHARED_MEDIA.md in RyShoe8/nucleas to prepare the LiveKit server, media gateway and Caddy route on the Nucleas VPS. Register a PlayBound project with camera disabled, premium enabled and three screen slots per room. Give staging a separate project and keys. Verify the production domain against the actual deployment.
2. Deploy the PlayBound server and launcher changes. Set NUCLEAS_MEDIA_KEY and NUCLEAS_MEDIA_CALLBACK_KEY on the PlayBound server only. Match these to the project's key and callbackKey. Each is a different 32-byte random secret encoded as hex. Do not share LiveKit credentials with PlayBound or reuse an existing integration secret.
3. Confirm the callback URL is https://playbound.club/api/integrations/nucleas/media and reaches the route directly without redirects or a login challenge. Both keys enable the new party action. Without them, existing Discord behavior continues.
4. Use two separate accounts to create a voice-enabled party and open **Voice & screen share**. Verify a free user can talk, mute, deafen, adjust a teammate's volume and share up to 720p30. Verify a Multi Pass member can enable up to 1080p60 and start an additional share. Only the presenter's own active pass unlocks higher quality. Players explicitly choose which screens to watch. Screen sharing sends video only.
5. Confirm a non-member cannot obtain a ticket, a removed user is disconnected on recheck, a disabled party hides the action and calls never start automatically. Check game launch with the gateway unavailable. Discord remains an independent option. Larger PlayBound parties can exceed the current 20-person voice limit.
6. Remove the two settings to disable native voice. Existing calls lose their leases after verification stops. Allow the gateway to remove them before shutting it down.

## Boundaries

POST /api/parties/[id]/media resolves the signed-in browser or linked launcher user. It reads membership, username and Multi Pass from the database. A successful response contains only the single-use ticket. The Nucleas client consumes it from the URL fragment and removes it immediately. Treat the link as private. The media service rechecks current access and tier through the authenticated batch callback before joining and periodically during a call.

PlayBound stores no audio or screen capture in party chat. The Nucleas Meetings transcription and AI features are confined to their original application. Media travels through the Nucleas SFU. Room IDs, account IDs, usernames and tiers are used to authorize calls. The SFU is a trusted relay. This implementation does not add end-to-end encryption.

## Tests

From platform run `npx vitest run src/lib/playTogether/media.integration.test.ts src/lib/playTogether/playTogether.test.ts src/lib/playTogether/partyActions.test.ts` and `npm run typecheck`. The integration tests use temporary MongoDB and a mock gateway. The Nucleas repository separately tests the real LiveKit server with simulated Chromium callers. Use real machines and networks for production acceptance.
