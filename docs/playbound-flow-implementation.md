# PlayBound navigation decisions and verification

[Compare nine paths](./playbound-flow-map.html#implemented) · [Inspect the original connections](./playbound-flow-map.html#map) · [Check a route](./playbound-flow-coverage.csv) · [Find a control in source](./playbound-flow-controls.csv)

**Keep Home, Games, Library, Play Together and Events.** The biggest detours came from moving a player to another area to complete a single action. The implementation keeps the party, selected game and current shelf in place wherever the original checks can run there.

This report supersedes the approval proposal in the [first review](./playbound-flow-review.md). The map opens on the revised paths. Its original graph of 470 items and 1,226 connections remains available at revision `bf22dda1` for comparison. These changes are local. No release was published.

## What changed

The counts below are transitions between pages, launcher views or shelves for the named starting point. They exclude opening a panel, choosing a filter, OS prompts and external sign-in. They describe the eligible paths in the code. There are no production usage measurements.

| Starting point | Implemented route | Before → after | Important exception |
| --- | --- | --- | --- |
| Web Events, signed in | Open the form in Events → publish → event detail | 2 → 1 page changes | Direct links, guests and presets retain the full creation page. Hide and resume keeps the draft while Events stays mounted. |
| Web game page, signed in | Start Party → create or reopen the lobby above the current page | 1 → 0 page changes | New tabs, invitations and the full view still have real destinations. |
| Launcher Play Together | Create a party → manage the lobby in place | 1 → 0 view changes | If the live controls cannot attach, Friends remains the recovery path. |
| Launcher Play Together | Scheduled → upcoming parties | 1 → 0 view changes | Opening a specific event is a deliberate detail view. Back returns to the previous section. |
| Launcher Installed or Owned | Open Store accounts or scan a folder → close on the same shelf | 1 → 0 forced shelf changes | Changing shelves to review imported titles is explicit. Manual executable selection and import review remain. |
| Running launcher, confirmed ready game | Web play or direct join → progress, cancel or retry over current view | 1 → 0 action views | Boot, incomplete server details, automatic server selection, uncertain installs, different editions and mod requests use the full flow. |

## Decisions from the second pass

**Scheduling.** A party tomorrow could disappear from the web view until the last 15 minutes. The launcher sent people to an Events filter. Both clients now use [a private schedule endpoint](../platform/src/app/api/events/scheduled/route.ts). It pages through upcoming and live parties by start time and ID. The viewer’s own plans and public suggestions are grouped separately on each loaded page. Only an organizer, legacy creator without an assigned organizer, or a player with a going or maybe RSVP sees an unlisted plan here. Social invitations remain in Inbox. Discovery preferences apply to suggestions. The response is private and uncached. Local times, refresh, retry, pagination, an empty state and Find a time are available. Tournaments and campaigns stay on Events.

**Party continuity.** [The web panel](../platform/src/components/friends/PartyWorkspace.tsx) uses the same party store, catalog access check, creation controls and lobby as Friends. It is available from Home, game pages, Library and Play Together. The [launcher panel](../launcher/renderer/partyWorkspace.js) moves the existing Friends lobby into the current view and restores it on collapse or navigation. There is one copy of the lobby controls. Check Friends for requests, availability and privacy. Existing voice, server, invitation and capacity rules remain in force. The launcher’s invite-only choice now sends the supported visibility value.

**Library and launch.** The selection shows the catalog description alongside existing local actions when one is available. The full detail page, per-edition choices, controller inputs, guides, orphaned imports, install checks and destructive confirmations remain available. The [handoff eligibility check](../launcher/renderer/readyAction.mjs) changes presentation only. It reuses the existing launch operations and never selects a different edition to qualify. No game recipes or saved settings changed.

**Devices and servers.** The web profile now links to `/devices`. The prior `/profile?section=devices` entry still renders. This PC in launcher settings links to the Devices view. Store accounts manages imports. Connected accounts covers profile and identity connections. Send to PC still needs the receiving machine’s acceptance. Play Remotely requests streaming. Owned and shared servers come before plan and creation controls on both clients. The existing instance links, hosting planner, practice controls, licensing and checkout paths remain.

**Kept separate.** Search suggestions and full results serve different tasks. Keep both until there is completion data. Keep the phone rail and compact Friends window. Preserve the public developer pages, private editing links and admin tabs with independent permissions. A combined admin editor would need evidence that drafts survive switching between all subforms. No role gates, controller URLs, billing checks or catalog entries were removed.

## What was checked

The [control index](./playbound-flow-controls.csv) records 4,677 source matches in 543 files. It includes 3,219 web matches, 1,338 launcher matches and 120 shared matches. It indexes markup, generated control factories, role attributes, native dialogs and window creation sites. Run `node platform/scripts/audit-flow-controls.cjs > docs/playbound-flow-controls.csv` from the repository root to refresh it. A dialog can have several matches. One picker can produce hundreds of choices. The index cannot count unique interactions or prove that every conditional option was exercised.

The [route and view ledger](./playbound-flow-coverage.csv) separates source coverage, browser responses, permission gates, missing fixtures and renderer dispatches. Its control count is the largest sampled DOM count for one visit, including shared navigation and hidden controls. A successful page response can include a login prompt, a redirect or an empty state.

The browser sweep recorded **204 visits across all 174 web page patterns**, including read-only access to all 68 admin patterns. This included general catalog, search, per-game and edition routes, store and hosting choices, sign-in and recovery, profiles, invitations, community, publishing, developer and staff tools. It also covered the launch gateway for play, direct join and edition install. Browser visits to a path cover a sample of its states.

- **130** patterns had a general page response. **10** redirected, including the older game play and servers URLs. **8** exposed a sign-in prompt, denial or empty state in at least one sample. **1** was the launch gateway with and without game details.
- **19** used a missing record or an invalid code, including discussion, device, hosting and some editor paths. These checks only cover that branch.
- **6** standalone game guide patterns depend on reviewed evidence missing from the test catalog. The OpenRA mods, requirements and saves guides returned HTTP 404. Other guide paths could return the site shell with an unavailable state. The main game tabs and the Combined Arms edition page were checked separately.
- An extra probe of `/developer/games` returned 404. It is outside the page inventory. The dashboard lives at `/developer` and links to the per-game edit page. No new route was introduced for this probe.

| Check | Result |
| --- | --- |
| Web accounts | Local Next.js with disposable MongoDB, 228 games and 111 editions. Guest, signed-in desktop, signed-in phone and read-only staff checks. Ordinary accounts were redirected away from admin pages. |
| Scheduling and publishing | Guest saw only the public plan. The host also saw their unlisted plan. Neither saw the other account’s private plan. Tested mobile detail and Back, event draft hide and resume, successful local publication and arrival on the returned detail. |
| Party management | One account reopened a lobby. A second account checked password validation, created a friends-only party with voice off, collapsed it and reopened it on the game page. The profile Devices link reached the standalone page. |
| Desktop renderer | Dispatched 22 launcher views in Chromium with the real renderer and preload interface backed by simulated desktop services. Multi Pass reached the loading shell. Separate checks covered both Library shelf directions, schedule to detail and Back, publication to detail, lobby creation and collapse, failed play and retry, direct join, duplicate requests and clearing a private plan on sign-out. A separate pass checked six settings sections, Devices, an offline schedule response, retry and a second page of results. |
| Web automation | 4,863 tests passed in the full run. A later 18-test focused run passed, including four added tests for scheduling and creation. The full run preceded the final four tests. TypeScript passed. Lint on the changed TypeScript files reported seven warnings and zero errors. |
| Launcher automation | 2,018 passed, 31 skipped and 75 failed. An isolated checkout of the original revision had 2,016 passes, the same 31 skips and the same 75 failing test locations. The two added readiness tests passed. The Electron binary download failed twice. Failures include unavailable Electron, a dependency download and native save or install checks. Native smoke tests could not run here. |
| Review map | Checked all nine comparison anchors and navigation back to the original map. No horizontal overflow on the comparison view at 320, 390 and 1,280 pixels. |

## Before release

1. Run the updated Electron smoke tests on a machine with the desktop binary. Cover native dialogs, keyboard and controller focus, cancellation, duplicate protocol delivery, offline starts, edition mismatches, store approval and denial, the embedded Multi Pass page and separate Friends window.
2. Exercise a live two-player session through invite, readiness, host transfer, installation, chat, microphone and screen permission, voice reconnect and leave. Verify Free and Multi Pass limits, Nucleas media and Discord fallback. Pair a physical controller and confirm remote-PC acceptance separately from streaming.
3. Use a disposable populated staging account for private editor variants, unsaved changes, server management, payment cancellation and recovery. Test billing with test credentials only. Recheck every missing-record branch in the ledger with a real fixture before treating it as verified.
4. Compare publication, invite-to-join, first install, launch and import completion against the prior build. Measure elapsed time, transitions, backtracking and errors. Exclude personal identifiers, invite codes, paths, chat and media. Pause rollout for a privacy leak, duplicate launch, lost draft, dropped call or unintended import. No new production tracking was enabled in this change.
