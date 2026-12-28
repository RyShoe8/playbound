# PlayBound experience pilot

The website and launcher use the same call panel, group picker and private profile summary. The pinned browser module was built from Nucleas commit `504976f`. The [party media guide](nucleas-party-media.md) covers credentials, permissions, server routing and rebuilding the client.

## Independent rollout controls

Set the corresponding variable to `0` on the PlayBound server to pause a feature. An unset variable enables the feature subject to the normal access checks. Apply configuration changes to every server instance.

| Variable | Effect of pausing | What stays available |
| --- | --- | --- |
| `PLAYBOUND_PARTY_CALLS` | Refuse new in-app connections | Existing calls, stopping capture, leaving and legacy tickets. Removing the project keys separately switches party voice back to Discord. |
| `PLAYBOUND_WIDE_ART` | Omit the new image fields on Home and in the bulk launcher catalog | The existing cover, any local art, and the current catalog content. Allow existing responses and launcher caches to refresh. |
| `PLAYBOUND_GROUP_GAMES` | Hide the picker on the next availability refresh and reject new group searches | Direct invitations, existing parties and scheduled plans |
| `PLAYBOUND_PARTY_PLANS` | Hide group scheduling and the Home shortcut on refresh. Stop new and pending event preparation requests. | Existing plans, RSVPs, individual scheduling, regular game and party handoffs |
| `PLAYBOUND_SESSION_SUMMARY` | Omit the recent session from the next private profile response | Existing play history, stats and sharing settings |

These switches do not modify saved preferences, publish catalog entries or change indexing rules. Older clients can continue calling the existing endpoints. Release the server before the updated launcher so clients can discover the available features.

## Planning a party

In **Play together**, choose up to three friends and a shared edition. Pick a time in the next six hours. Availability reports who marked themselves free at the start. It does not reserve anyone’s time. **Schedule & invite** creates a two-hour unlisted event. If a delivery fails, **Retry remaining** keeps the plan while that picker is open. After reloading, open the original invitation or plan before creating another one.

Home shows the live party first, then an ongoing or upcoming party the player hosts or marked **Going**. **Maybe** does not qualify. The shortcut does not start voice or create a room. For immediate invitations, the server checks the current roster and available capacity, including seats that invitees can bring. The join step still enforces the live limits.

Before a party starts, the organizer and confirmed players can use **Prepare on PC** for eligible games. The web flow uses the existing device transfer service and its navigation rollout. Choose an online compatible launcher and confirm there within two minutes. **Prepare on this PC** checks the plan again on the launcher. Both paths open the game or edition for review. They do not install, launch, schedule future work or claim that a device is ready.

## Acceptance checks

1. Join from two members in a private party. Check a voice-disabled party first. Only the leader can enable the room, and enabling it should leave every microphone off. Follow the [call checks](nucleas-party-media.md#client-releases-and-tests) on the packaged Windows launcher. Test two networks with different upload speeds, plus one existing Nucleas meeting.
2. Select two or three friends in **Play together**. Verify a shared build and an incompatible one. Review the edition, try **Pick for us**, then **Undo**. Change the party edition from another device before inviting. The stale request must stop. A shared library entry is account-level evidence. Confirm the current machine in party readiness.
3. Inspect a base game and two editions in the game and edition editors, Home, Library and launch. Test a missing first image, a portrait, an offline restart and a cold cache. The title and edition must stay visible when artwork cannot load. Check time to launch separately from image loading.
4. With reduced motion or a call active, confirm a trailer waits for an explicit click. Leaving a tab should silence its preview. Confirm the owner's recent play summary on the private profile and the absence of that summary on the public profile.
5. Exercise a mod update, rollback and repeat update with player edits. Verify that restored shipped files can still update and edits stay intact.
6. Schedule for four people, then retry after interrupting one delivery. Verify that only the missing invitation is sent. Open the notification on a launcher before the player responds. Check **Maybe** and **Going**, then change the edition before confirming a PC request. The old request should stop. Repeat with an offline PC and with a cancelled event.
7. Invite a group into a full party. Check that nobody receives a partial invitation. Repeat with a member already in the lobby, a MultiPass holder who adds seats and a game with a lower player limit.

Run these local checks from the PlayBound root. The browser scripts use the launcher's Playwright dependency. Set `CHROMIUM_BIN` to the browser executable when using a system Chromium installation.

```sh
(cd launcher && npm run sync:ui && node scripts/check-party-experience.cjs)
(cd launcher && node --test services/autoUpdate.test.js services/launchArtwork.test.js renderer/playTogether.test.mjs renderer/partyPreparation.test.mjs renderer/partyStore.test.mjs services/transferPolicy.test.js)
node platform/scripts/smoke-party-plans.cjs
(cd platform && npx vitest run src/lib/friends/availability.integration.test.ts src/lib/events/partySchedule.integration.test.ts src/lib/devices/transfer.test.ts 'src/app/api/parties/[id]/invite/route.test.ts')
(cd platform && node scripts/smoke-hero-media.cjs)
(cd platform && npx vitest run src/lib/friends/groupGames.integration.test.ts src/lib/friends/matchGame.test.ts src/lib/experienceRollout.test.ts src/lib/gameActivity/lastSession.test.ts src/app/api/launcher/catalog/route.test.ts)
```

## Artwork scope

This release delivers existing wide images, fallbacks and crop checks. A catalog-wide replacement still needs a current authorized export, usage rights and suitable source files. Target 2560 × 1440 landscape masters and 1200 × 1800 posters. Record inherited assets separately. Preview each replacement, preserve the earlier reference and use the admin editor or the reviewed catalog wave for published content.
