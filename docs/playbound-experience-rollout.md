# PlayBound experience pilot

The website and launcher use the same call panel, group picker and private profile summary. The pinned browser module was built from Nucleas commit `504976f`. The [party media guide](nucleas-party-media.md) covers credentials, permissions, server routing and rebuilding the client.

## Independent rollout controls

Set the corresponding variable to `0` on the PlayBound server to pause a feature. An unset variable enables the feature subject to the normal access checks. Apply configuration changes to every server instance.

| Variable | Effect of pausing | What stays available |
| --- | --- | --- |
| `PLAYBOUND_PARTY_CALLS` | Refuse new in-app connections | Existing calls, stopping capture, leaving and legacy tickets. Removing the project keys separately switches party voice back to Discord. |
| `PLAYBOUND_WIDE_ART` | Omit the new image fields on Home and in the bulk launcher catalog | The existing cover, any local art, and the current catalog content. Allow existing responses and launcher caches to refresh. |
| `PLAYBOUND_GROUP_GAMES` | Hide the picker on the next availability refresh and reject new group searches | Direct invitations, existing parties and scheduled plans |
| `PLAYBOUND_SESSION_SUMMARY` | Omit the recent session from the next private profile response | Existing play history, stats and sharing settings |

These switches do not modify saved preferences, publish catalog entries or change indexing rules. Older clients can continue calling the existing endpoints. Release the server before the updated launcher so clients can discover the available features.

## Acceptance checks

1. Join from two members in a private party. Check a voice-disabled party first. Only the leader can enable the room, and enabling it should leave every microphone off. Follow the [call checks](nucleas-party-media.md#client-releases-and-tests) on the packaged Windows launcher. Test two networks with different upload speeds, plus one existing Nucleas meeting.
2. Select two or three friends in **Play together**. Verify a shared build and an incompatible one. Review the edition, try **Pick for us**, then **Undo**. Change the party edition from another device before inviting. The stale request must stop. A shared library entry is account-level evidence. Confirm the current machine in party readiness.
3. Inspect a base game and two editions in the game and edition editors, Home, Library and launch. Test a missing first image, a portrait, an offline restart and a cold cache. The title and edition must stay visible when artwork cannot load. Check time to launch separately from image loading.
4. With reduced motion or a call active, confirm a trailer waits for an explicit click. Leaving a tab should silence its preview. Confirm the owner's recent play summary on the private profile and the absence of that summary on the public profile.
5. Exercise a mod update, rollback and repeat update with player edits. Verify that restored shipped files can still update and edits stay intact.

Run these local checks from the PlayBound root. The browser scripts use the launcher's Playwright dependency. Set `CHROMIUM_BIN` to the browser executable when using a system Chromium installation.

```sh
(cd launcher && npm run sync:ui && node scripts/check-party-experience.cjs)
(cd launcher && node --test services/autoUpdate.test.js services/launchArtwork.test.js renderer/playTogether.test.mjs renderer/partyStore.test.mjs)
(cd platform && node scripts/smoke-hero-media.cjs)
(cd platform && npx vitest run src/lib/friends/groupGames.integration.test.ts src/lib/friends/matchGame.test.ts src/lib/experienceRollout.test.ts src/lib/gameActivity/lastSession.test.ts src/app/api/launcher/catalog/route.test.ts)
```

## Artwork scope

This release delivers existing wide images, fallbacks and crop checks. A catalog-wide replacement still needs a current authorized export, usage rights and suitable source files. Target 2560 × 1440 landscape masters and 1200 × 1800 posters. Record inherited assets separately. Preview each replacement, preserve the earlier reference and use the admin editor or the reviewed catalog wave for published content.
