# PlayBound experience pilot

The [implementation checkpoint](playbound-experience-plan.md) starts with the measured artwork pilot, then extends the existing party and in-game controls. This runbook covers the features already implemented and their rollback switches.

The website and launcher use the same call panel, group picker and private profile summary. The pinned browser module was built from Nucleas commit `504976f`. The [party media guide](nucleas-party-media.md) covers credentials, permissions, server routing and rebuilding the client.

## Independent rollout controls

Set the corresponding variable to `0` on the PlayBound server to pause a feature. An unset variable enables the feature subject to the normal access checks. Apply configuration changes to every server instance.

| Variable | Effect of pausing | What stays available |
| --- | --- | --- |
| `PLAYBOUND_PARTY_CALLS` | Refuse new in-app connections | Existing calls, stopping capture, leaving and legacy tickets. Removing the project keys separately switches party voice back to Discord. |
| `PLAYBOUND_WIDE_ART` | Pause linked poster and wide art in newly generated catalog and launcher responses | The existing cover, any local art, and the current catalog content. Allow existing responses and launcher caches to refresh. |
| `PLAYBOUND_GROUP_GAMES` | Hide the picker on the next availability refresh and reject new group searches | Direct invitations, existing parties and scheduled plans |
| `PLAYBOUND_PARTY_PLANS` | Hide group scheduling and the Home shortcut on refresh. Stop new and pending event preparation requests. | Existing plans, RSVPs, individual scheduling, regular game and party handoffs |
| `PLAYBOUND_SESSION_SUMMARY` | Omit the recent session from the next private profile response | Existing play history, stats and sharing settings |

These switches do not modify saved preferences, publish catalog entries or change indexing rules. Older clients can continue calling the existing endpoints. Release the server before the updated launcher so clients can discover the available features.

## Local invitation and package checks

From `platform`, run `npx vitest run src/lib/playTogether/partyInvites.integration.test.ts` against the temporary MongoDB fixture. From `launcher`, run `node scripts/check-invite-notifications.cjs` to exercise the tray with simulated replies.

To check an unpacked Windows build in an isolated profile, set `PLAYBOUND_TEST_ARCHIVE=1` and `PLAYBOUND_TEST_ARCHIVE_DIR` to the absolute path of its `win-unpacked` directory in a temporary shell. From `launcher`, run the following command.

```powershell
npx playwright test scripts/smoke/controller-navigation.spec.js scripts/smoke/experience.spec.js scripts/smoke/browser-play.spec.js scripts/smoke/resizing.spec.js -g "Friend Size|Control Center|browser play|hot-plugged pad"
```

The harness loads the packaged archive under Electron. Test the installer and live account flows separately.

## Planning a party

In **Play together**, choose up to three friends and a shared edition. Pick a time in the next six hours. Availability reports who marked themselves free at the start. It does not reserve anyone’s time. **Schedule & invite** creates a two-hour unlisted event. If a delivery fails, **Retry remaining** keeps the plan while that picker is open. After reloading, open the original invitation or plan before creating another one.

Home shows the live party first, then an ongoing or upcoming party the player hosts or marked **Going**. **Maybe** does not qualify. The shortcut does not start voice or create a room. For immediate invitations, the server checks the current roster and available capacity, including seats that invitees can bring. The join step still enforces the live limits.

Before a party starts, the organizer and confirmed players can use **Prepare on PC** for eligible games. The web flow uses the existing device transfer service and its navigation rollout. Choose an online compatible launcher and confirm there within two minutes. **Prepare on this PC** checks the plan again on the launcher. Both paths open the game or edition for review. They do not install, launch, schedule future work or claim that a device is ready.

### Compare Windows builds

With the same archive settings, run `node scripts/check-launch-cost.cjs` once per unpacked directory. Let other builds and tests finish first. The harness uses a local SVG, records the first and five repeated launch screens and samples visible and hidden processes. A second animation callback approximates first paint. These numbers do not measure time to the first frame of a game. For the hidden HUD lifecycle test, use the launcher Electron executable with `scripts/check-pulse-hud.cjs`. Its simulated frames require no OS tracing permissions.

## Recover a library copy

In **Control Center → Downloads → Storage**, choose **Copy and switch** for an eligible managed edition. Review the byte count and both paths before confirming. The launcher leaves the original in place. Imported, store-managed and modded installations are excluded.

If PlayBound stopped after finishing the copy but before saving its location, open Storage again. Choose **Verify and switch**. After confirmation, the launcher compares both manifests and every file, then checks for changes before updating the library record. It needs both folders online. It does not copy the game again. If the files differ, leave both folders in place and review them before making any changes. A partially written staging folder is never selected.

From `launcher`, run `npx playwright test scripts/smoke/library-restart.spec.js` using the archive settings above to check recovery. The fixture uses temporary files. It tests Cancel, a confirmed copy, a restored pre-switch record, a verified switch and another offline restart with the original folder unavailable.

## Last session

On the private gaming profile, **Play again** opens the game or exact edition for review on web and in the launcher. The server resolves the last completed session against the current published catalog and active, public builds. A missing edition or failed lookup leaves the summary readable and removes the replay shortcut. No launch, installation, room reconnection or invitation happens automatically. Shared profiles omit the summary. Dismissal lasts until the panel is loaded again.

## Browsing picks

In the redesigned catalog, **Pick for us** uses the current ordering on Discover, Editions and Search. It rotates through the first six unseen eligible results, then goes deeper. Search draws from game results. Open Editions to choose a specific build. The launcher waits for an updated feed confirming the build is public before suggesting it. The picker skips unsupported devices and unpublished results. **Pick another** and **Undo** only change the suggestion. **View game** or **View edition** opens the existing detail page.

Party size requires a supported multiplayer route and a known player limit. It does not check friends’ libraries or the live roster. Use **Play together** for those checks. The web library filter excludes exact saved and installed builds on Editions. The launcher’s **Installed on this PC** only uses completed local records. Public quick filters and sorting stay in the web URL. Library and hardware filters stay private.

## Acceptance checks

1. Join from two members in a private party. Check a voice-disabled party first. Only the leader can enable the room, and enabling it should leave every microphone off. Follow the [call checks](nucleas-party-media.md#client-releases-and-tests) on the packaged Windows launcher. Test two networks with different upload speeds, plus one existing Nucleas meeting.
2. Select two or three friends in **Play together**. Verify a shared build and an incompatible one. Review the edition, try **Pick for us**, then **Undo**. Change the party edition from another device before inviting. The stale request must stop. A shared library entry is account-level evidence. Confirm the current machine in party readiness.
3. Inspect a base game and two editions in the game and edition editors, Home, Library and launch. Test a missing first image, a portrait, an offline restart and a cold cache. The title and edition must stay visible when artwork cannot load. Check time to launch separately from image loading.
4. With reduced motion or a call active, confirm a trailer waits for an explicit click. Leaving a tab should silence its preview. Confirm the owner's recent play summary on the private profile and the absence of that summary on the public profile.
5. Exercise a mod update, rollback and repeat update with player edits. Verify that restored shipped files can still update and edits stay intact.
6. Schedule for four people, then retry after interrupting one delivery. Verify that only the missing invitation is sent. Open the notification on a launcher before the player responds. Check **Maybe** and **Going**, then change the edition before confirming a PC request. The old request should stop. Repeat with an offline PC and with a cancelled event.
7. Invite a group into a full party. Check that nobody receives a partial invitation. Repeat with a member already in the lobby, a MultiPass holder who adds seats and a game with a lower player limit.
8. On both clients, pick from four-player controller games. Undo a second choice, drop a filter and check the remaining results. Verify a pending PC check and a failed artwork URL. Open a specific edition. No game, installer, party or invitation should start.
9. Open the artwork inventory as an admin viewer. Compare a game with a stored build, a virtual build and an unpublished entry. Verify the first check measures each eligible source once. Stop a batch and compare the export with the table.

Run these local checks from the PlayBound root. The browser scripts use the launcher's Playwright dependency. Set `CHROMIUM_BIN` to the browser executable when using a system Chromium installation.

```sh
(cd launcher && npm run sync:ui && node scripts/check-party-experience.cjs)
(cd launcher && node --test services/autoUpdate.test.js services/launchArtwork.test.js renderer/playTogether.test.mjs renderer/partyPreparation.test.mjs renderer/partyStore.test.mjs services/transferPolicy.test.js)
node platform/scripts/smoke-party-plans.cjs
node platform/scripts/smoke-discovery-pick.cjs
node platform/scripts/smoke-linked-artwork.cjs
(cd launcher && node scripts/sync-shared-ui.js && node scripts/check-party-experience.cjs && node scripts/check-invite-notifications.cjs)
(cd launcher && npx --no-install electron scripts/check-party-voice.cjs)
(cd launcher && npx --no-install playwright test scripts/smoke/controller-navigation.spec.js scripts/smoke/experience.spec.js scripts/smoke/browser-play.spec.js scripts/smoke/resizing.spec.js -g 'Friend Size|Control Center|browser play|hot-plugged pad')
(cd platform && npx vitest run src/lib/playTogether/notificationState.test.ts)
(cd launcher && npx --no-install electron scripts/check-pulse-hud.cjs)
(cd platform && npx vitest run src/lib/artwork/ src/lib/imageHosts.test.ts src/lib/gameActivity/read.integration.test.ts)
(cd platform && npx vitest run src/lib/discoveryPick.test.ts src/app/api/library/route.test.ts src/app/api/launcher/editions/route.test.ts src/components/admin/ArtworkPreview.test.ts src/app/api/admin/artwork/route.integration.test.ts)
(cd platform && npx vitest run src/lib/friends/availability.integration.test.ts src/lib/events/partySchedule.integration.test.ts src/lib/devices/transfer.test.ts 'src/app/api/parties/[id]/invite/route.test.ts')
(cd platform && node scripts/smoke-hero-media.cjs)
(cd platform && npx vitest run src/lib/friends/groupGames.integration.test.ts src/lib/friends/matchGame.test.ts src/lib/experienceRollout.test.ts src/lib/gameActivity/lastSession.test.ts src/app/api/launcher/catalog/route.test.ts)
```

## Reviewed scenes

[Scene selections](../platform/src/lib/artwork/scenes.json) live in the server projection. Each choice binds the current game title, cover URL and gallery position, including public timestamps. An edition also requires the same public active edition ID, title and hero URL. `editionGallery` selects the edition gallery. Otherwise the scene illustrates the base game. An optional `original` binds a measured store master to the exact smaller gallery entry. Compare product and image identifiers before choosing a master. Posters must match the specified gallery position or the parent's current poster or cover.

Check both the public game edition list and the installable launcher feed. Preserve clean photos, screenshot numbering and trailer priority. A failed logo must leave the screenshot visible. Editing the bound source retires the scene. Removing its row restores the previous projection. The existing wide art switch disables this layer too.

Run `src/lib/artwork/scenes.test.ts` in platform Vitest, `platform/scripts/smoke-linked-artwork.cjs`, `launcher/renderer/heroMedia.test.mjs` with Node's test runner and `launcher/scripts/check-party-experience.cjs`. The Electron cost fixture measures a local test image and UI paint only.

## Artwork scope

Expand **Game and edition artwork** on **Admin → Games** to request a fresh, read-only inventory. The report separates current stored URLs from candidates resolved by the catalog and lists unpublished records separately. A shared URL indicates possible reuse. Verify the edition, image content and permission yourself. The report cannot see local launcher overrides, network fallbacks or which image a player ultimately saw.

Use **Linked** to see the provider and the dimensions measured during review. **No linked wide art** includes rows that still use catalog images. Project logos appear separately with their native dimensions and do not count as wide images. **Shared URL** counts each published entry once across both poster and wide sources. Virtual editions commonly share their parent’s art. Use **Preview** under either source to inspect all six crops. The page waits for a preview or check before fetching image files.

Filter or search before checking. Each click measures up to eight distinct eligible originals in sequence, in the browser. Stop or collapse the panel to cancel. A load error can also mean a temporary network problem. Refresh clears live measurements and restores the review dimensions. **Export matches as CSV** includes all matches across pages, with game install counts, selected sources, usable pixels and links to review. **Export all as JSON** includes every row, including non-public entries, original URLs and completed checks. Keep this file private.

The editors show poster, phone, card, launch, ultrawide and TV previews with the remaining source pixels. A catalog-wide replacement still needs a current authorized export, usage rights and suitable source files. Target 2560 × 1440 landscape masters and 1200 × 1800 posters. Record inherited assets separately. Preview each replacement, preserve the earlier reference and use the admin editor or the reviewed catalog wave for published content.

### Keep a review record

Open the **wide** or **poster** preview and choose **Keep**, **Replace** or **Needs source**. Record the permission status and what worked or failed in the crops. A replacement or confirmed permission needs a source reference. For an unsupported or missing image, **Review** opens the same fields without requesting the image. Permission defaults to **Unverified**.

Select **Save review** to keep the note in this tab. **Reviewed** shows published entries with a matching note. The edition, title, role and full image URL are part of that match. The same picture can have different decisions for its wide and poster uses. A refreshed URL needs a fresh review.

Use **Export matches as CSV** for the filtered list with current decisions. **Export all as JSON** includes notes for older sources with `current: false`. Export before leaving or reloading the page. These records stay private to the browser and never write to the catalog.

## Artwork delivery and storage

The server reads `platform/src/lib/artwork/links.json` when projecting a published game or public build. The index holds URL and dimension metadata only. Verify the store product or publisher, measure the original, and check the title, cover pathname and exact alternate edition ID before adding an entry. A change to a matched title, pathname or edition ID retires the association. Check content and usage rights before release. The same pathname with a different host or query string still matches.

A reviewed [gallery selection](../platform/src/lib/artwork/gallery.json) must match the title, cover pathname, edition ID where applicable, and exact screenshot URL at its zero-based index. A site-relative path may match its canonical playbound.club URL. Removing, replacing or moving that screenshot retires the selection. The original must already be present in the gallery. A Steam reference also retires if the game supplies a conflicting Steam app ID.

Use the source suited to the surface. A 3840 × 1240 panorama yields a 1240-line 16∶9 crop. Many Steam portrait files measure 600 × 900, even when advertised as double resolution. The inventory flags those below target. Grid tiles use resized images on approved paths. Original catalog references, including older Vercel Blob URLs, remain available for compatibility. No game release metadata, install recipes or search indexing settings change.

For a broken edition asset, confirm the original returns a persistent error and review its replacement on the same project site. The optional `coverRepair` matches the entire stored hero URL. Each entry in `screenshotRepairs` matches the entire URL and its zero-based slot. The projection leaves new, removed or moved images alone and skips a replacement already present in the gallery. Neither repair writes to the stored edition. When the editor fixes the original, retire the corresponding repair from the index.

Store refresh keeps external URLs. New admin image uploads, website captures and event covers use the existing `S3_ARCHIVE_*` configuration for the private `playbound` bucket on `https://s3.rogly.net`. The image writer uses `playbound/artwork/v1/`. The public `/media/artwork/<digest>.webp` route reads only that prefix and verifies the content before returning a cacheable WebP. Never make the bucket public. The canonical site URL must serve this route. Avoid using this public artwork path for private content.

The browser shrinks large raster uploads for the function request limit. If a file remains over 4 MiB, use a smaller source or paste a link. Sharp encodes uploaded artwork as WebP up to 2560 pixels on its longest edge. No image upload falls back to Vercel Blob. If storage is unavailable, keep the current cover and use an external URL. The wide art switch controls the presentation layer independently of uploads. Test an authorized upload and a cold read in the target environment before releasing the editors.
