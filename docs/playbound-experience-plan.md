# PlayBound experience plan

Local implementation · 28 December 2026 · Original source baseline `b42d7b867`

**Finish the artwork pass first.** Then make the same game, edition and party follow the player from discovery to the end of a session. Put in-game actions in the existing Control Center. Keep device-specific tools out of the way until they work on that PC.

The [pilot runbook](playbound-experience-rollout.md) covers existing behavior and rollout switches. This document records the local implementation and open release checks. No production writes or launcher release were part of this pass.

## Implementation checkpoint

| Area | Implemented locally | Remaining verification |
| --- | --- | --- |
| Artwork | Ranked review queue, on-demand screenshot comparison, fit for wide panoramas and title cards, corrected Reloaded art, DXX-Rebirth logo and Crystallized Nexus header | Confirm final appearance on actual devices and time cold and warm starts. Continue sourcing by reach. |
| Parties | One shared function prioritizes game, edition, mod and version blockers across the website roster, launcher and launch screen. Invitations use the selected party, with a shared expiry and response state across clients. | Confirm two real accounts across two networks, voice and entitlement behavior in packaged clients. |
| Control Center | Running game and edition, guide, party, active voice controls, TV Mode in Device, stable layout IDs, alert preferences, Back hold, Paste and optional Windows shortcut | Test physical pads, input leakage, switching displays, real clipboard permissions and live voice conflicts. The foreground game can receive the shortcut. Leave it off unless an unused button is available. |
| Pulse | Off by default. Click-through Windows HUD, 60 one-second frame-time samples, optional CPU and RAM, local summary, manual clear and launcher PC check | The temporary Intel console encountered Windows access restrictions. Three hidden Electron display modes passed with simulated frames. Measure real captures, overhead and in-game focus before rollout. GPU sensors stay in Device. No website sync or aggregate measurements. |
| Library | Review eligible game updates, recheck before install, show drive space, confirm cache cleanup, copy a verified eligible edition into the current library and switch its record | Simulated low space, interrupted copies, offline file verification and retry passed. Copies retain their source. Handled failures clean unchanged staging files. Power loss, changed files or disconnected drives can leave a partial directory. An offline three-launch fixture recovered the copy with the old folder disconnected on the final restart. A physical drive removal during transfer and a full installer upgrade still need device checks. Mods continue through the existing separate updater. |
| Graphics | Retain existing presets and history. Offer installed Lossless Scaling and vendor tools when detected at supported locations | Verify on actual hardware. No new graphics library replacements or vendor power settings. |

The Pulse summary is held in memory for this launcher session and is cleared on account change. It requires at least ten seconds of measured intervals and sixty frames. A tracked build or PlayBound display/settings change invalidates it. In-game settings outside PlayBound and hardware changes are not fully observable. The reading is historical and never changes the compatibility verdict.

The shortcut helper watches one opted-in direct game PID while its window is foreground. Hold the assigned button by itself for 0.8 seconds and release. Browser games retain their separate frame shortcut. Voice control conflicts disable the new shortcut. The notification bell keeps messages during quiet periods. Popup previews are suppressed throughout a PlayBound call to protect screen sharing.

### Windows verification

The unsigned 0.3.317 Windows directory build passed 13 offline Electron scenarios using its packaged `app.asar` and temporary profiles. After the last artwork adjustment, a new directory build passed the three relevant Control Center, Friend View and offline recovery scenarios. All 20 sampled files from that build matched the working tree byte for byte, including the shared notification module, curtain styles and Windows button helper. This check used the smoke harness. Installing, updating and running the released executable with real accounts remain open.

The isolated Electron launcher passed browser play, controller navigation, Control Center and Friend View checks. Ten open and close cycles passed for each of F9, standard buttons and swapped buttons. Simulated inputs exercised hot-plug, Home hold, manual paste with a mock clipboard, return from a browser game and changing button preferences with Friend View open. Returning to the library restored the search, focus and selection. The isolated voice view used a stubbed call. Windows reported virtual controller devices only.

A party invitation now creates access to the selected room before sending one party alert. Retry reuses the pending invitation. A direct request for the same game stays separate, as does an invitation to another room. An invite-only party can receive its first guest before choosing a game. A refused join leaves the invitation available for retry until it expires. The [database checks](../platform/src/lib/playTogether/partyInvites.integration.test.ts) cover both ways to join, cancellation, decline, concurrent submissions and delivery failure.

New play invitations carry their server deadline. Moving a pending invite to a different room updates the original notice. Accepting, declining or cancelling removes its actions on refresh. The website and launcher share that state. Existing records without a deadline still rely on the server to validate a response. No history was rewritten. Party membership and game eligibility remain server checks. The tray fixture covered expiry, a failed response followed by retry, repeated input and a replacement notice arriving mid-request.

### Local checks with two accounts

The isolated Next.js preview used two temporary accounts, a disposable MongoDB replica set, the bundled catalog and a mobile browser at 390 × 844. [Phone to PC](../launcher/scripts/smoke/transfer.spec.js) exercised selection, receipt, cancellation, an explicit launcher confirmation, edition routing and the rejection of a stale party selection. A second account could not see or target the first account’s device. After the party selection changed back, opening the current room succeeded. No installation ran.

The [invitation rehearsal](../launcher/scripts/preview-invites-check.cjs) used the same two local identities. They became friends, repeated the same invitation, saw one alert, declined, re-invited and joined. The room membership and read status matched. No real person was contacted. The isolated server, database and temporary credentials have been removed. Two different networks and actual call quality remain untested.

## What a player should experience

1. **Choose.** Home shows the current party or next confirmed plan. In a filtered list, **Pick for us** suggests a build. **Play together** checks what selected friends can play. The same recognizable art and edition name follow that choice into the library and launch screen.
2. **Get ready.** Show one next action per player, such as **Install on device**, **Review missing mod** or **Join party**. An offline PC or a changed edition explains why the action is unavailable. A game in someone's library alone never earns a ready check.
3. **Play.** Open Control Center. The running game, edition, elapsed time and **Return to game** stay at the top. The first row offers the relevant party or mic action, guide and performance. A download or invitation only takes space when there is something to act on.
4. **Finish.** A private summary shows time played, the exact edition and any reliable performance measurements the player requested. **Play again** opens that build for review. Dismissing the summary takes one action.

## 1 · Artwork pilot

### Catalog-wide review · 29 December 2026 UTC

The game pages and launcher feeds together expose 378 games and 239 nonvirtual editions. The launcher’s installable list has 211 nonvirtual editions and 354 virtual editions. Check the public game edition endpoint before classifying an artwork link as inactive. All eight earlier unmatched references still match their edition IDs and artwork in the game catalog.

The local [scene selections](../platform/src/lib/artwork/scenes.json) cover 56 games and 59 editions. They include the 34 priority editions and nine games on the 53-game playtime list. Recent completed playtime determines the order, with all-time entries filling gaps. Keep established art where alternatives show a different product, an installer, promotional text or a menu.

| Display role | Local result |
| --- | ---: |
| Landscape selections | 112 |
| Title logos | 69 |
| Portrait selections | 25 |
| Landscapes supporting a 2560 × 1440 crop | 63 of 617 |
| Covers at least 1200 × 1800 | 11 of 617 |

Of the 34 priority editions, 33 use game gallery backgrounds and TES3MP uses its edition gallery. The backgrounds do not verify what a mod changes. Twenty-six have a title mark. The four Asheron's Call servers, Shattered Worlds, Heavy Gear II World Studio and both Ur-Quan Masters editions have no separate verified mark.

The review tracks 17 specific permission questions. Linked references and successful requests do not establish reuse rights. Confirm rights separately before redistributing an asset.

### Earlier artwork review · 28 December 2026

The public feeds contain 378 games and 566 editions. Of those editions, 354 are virtual and inherit their game's art. This leaves 590 independent listings. The figures below include this artwork update.

| Review result | Count |
| --- | ---: |
| Games in this update | 21 |
| Editions in this update | 32 |
| Editions still using a parent wide image | 20 |
| Wide images meeting 2560 × 1440 after a 16∶9 crop | 28 |
| Covers meeting 1200 × 1800 | 9 |
| Displayed wide or cover dimensions still unknown | 0 |

The 53 changes include 51 artwork selections, a replacement for the missing OpenMercs cover and three screenshot repairs for one DuneCity edition. The editor keeps the stored originals. Seven historical edition references remain inactive. Measured dimensions describe the files checked during this review. They do not establish ongoing availability or display rights.

The original project logos now pair with [D1X-Rebirth in retro mode](https://github.com/dxx-rebirth/dxx-rebirth/blob/3701664cf381e2ddef28c79ee9aa304b3d08d293/d1x-rebirth/io.github.dxx_rebirth.dxx_rebirth.d1x-rebirth.metainfo.xml), [LegacyDDON’s White Dragon Temple](https://www.legacyddon.com/news/treasure-lots-pawns-and-clan-dungeons) and [BC46’s Omicron Alpha for Freelancer HD Edition](https://www.moddb.com/mods/freelancer-hd-edition/images/omicron-alpha). [Sake906’s UnMech3 combat scene](https://www.moddb.com/mods/unmech3/images/desoridge-1) replaces a parent fallback as well. All four images loaded without authentication with PlayBound as the referrer. Check display and cropping permissions before release.

The next three scenes passed the same delivery check. [Gorasu’s FDFMOD briefing](https://www.moddb.com/mods/finnish-defence-forces-mod-13-for-arma-cold-war-assault-remastered/images/image-8) comes from the Cold War Assault Remastered package. [Armitxes’ test farm](https://www.curseforge.com/stardewvalley/mods/unlimited-players/gallery) shows nine players together. [Nemesis of Katarn](https://www.moddb.com/mods/nemesis-of-katarn/images/nemesis-of-katarn-sneak-peak105) uses theunbeholden’s ModDB screenshot. Its original 4∶3 frame includes small capture text along the top edge. Review the crop and permissions before release. JKHub returned HTTP 403 for all three Jedi Outcast campaign images, so The Dark Alliance and A Plot Is Brewing in the Outer Rim still use the parent image.

The [Freedoom gallery](https://freedoom.github.io/screenshots.html) identifies the GZDoom screenshots and their terms. Retain the [project notice](../platform/public/library-owned/freedoom-COPYING.txt). PlayBound captured Phase 2 offline in [Zandronum](https://playbound.club/media/artwork/a4a2d9512fb0818a4fd1e59b49692ad8f99df3cc7e2a96265799e37302210929.webp) and from a bundled replay in [DSDA-Doom](https://playbound.club/media/artwork/9b9204c11874e370432cc56226bb4b5a6ea54a4b24ce80c69434a233df1771e7.webp). Both public WebP files matched the prepared 2560 × 1440 images byte for byte. The edition links use the verified originals. Keep the ČSLA II wallpapers out of the release unless the authors separately permit commercial use.

Keep Paragon Engine and Populous Reincarnated on their existing shared artwork while checking for separate commercial permission under [EA’s content policy](https://help.ea.com/en/articles/security-and-rules/ea-content-policy/). The [Ur-Quan Masters 0.8 content notice](https://sources.debian.org/src/uqm-content/0.8.0%2Bdeb-1/debian/copyright) lists CC BY-NC-SA 2.5 and allows copies as part of a game distribution. Confirm rights for standalone catalog screenshots separately, including the Classic DOS presentation.

### Previous catalog snapshot · 28 December 2026

The refreshed launcher feeds contained 359 games and 546 editions. Review 210 stored editions independently. The other 336 were virtual listings that reuse the parent. Of the 569 independent listings, 36 editions still rely on a parent wide image. Some have a separate logo or poster. Seven historical edition links had no public match and were left inactive.

The local selection adds 44 games and 15 editions. There are 29 new external reference sets (22 Steam, one GOG, six project) and 30 existing gallery selections. Browser review included native dimensions and a visual comparison. Earth 2140 Trilogy uses GOG's trilogy image and OpenE2140 has independent art. The Steam IDs returned for 0 A.D., SuperTuxKart and Veloren identified unrelated products.

Only 20 of the 569 wides reached 1440 usable lines at 16∶9 and eight covers met the poster dimensions. Eighty listings still need at least one manual size check. These counts describe the public snapshot with local selections applied.

Wildfire Games [licenses 0 A.D. screenshots](https://play0ad.com/press/) under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The [gallery](https://play0ad.com/media/screenshots/) identifies Babylon Paradise. Keep its credit in the website and launcher. Other store or project links have no blanket redistribution clearance recorded here. Keep the review export private. Recheck the three failed DuneCity gallery references against the [project gallery](https://dunelegacy.com/dune-city.html) in the edition editor.

### Earlier inventory

The [public launcher feed](https://playbound.club/api/launcher/catalog) changed from 319 to 320 games during review. The table uses the later snapshot. Every base game had a cover URL. All linked wide and poster URLs matched the corresponding role and entry in the [reviewed index](../platform/src/lib/artwork/links.json). Dimensions below use those matched records. The six smallest wides were also measured again directly.

| Public entries | Total | Linked wide | Linked poster | Wide crop ≥ 1080 lines | Wide crop < 720 lines |
| --- | ---: | ---: | ---: | ---: | ---: |
| Games | 320 | 216 | 158 | 157 | 5 |
| Editions in the feed | 203 | 31 | 16 | 24 | 1 |

Only eight linked wides reach the 2560 × 1440 target after cropping. One linked poster reaches 1200 × 1800. These are sourcing goals. Keep strong originals that read well at their actual display size. Every base game had a wide candidate through linked art, hero or screenshot. **51 editions** had neither a linked wide nor their own hero. They may display inherited or local artwork. Confirm the actual surface before classifying a problem.

### First eight entries

The first six rows compare the verified wide with the first catalog screenshot, or the edition's existing hero for Reloaded. Usable lines equal the smaller of the original height and the width multiplied by 9/16, rounded down. These are resolution checks. Subject, permissions, composition and text contrast still require visual review.

| Game or edition | Current wide → usable lines | Alternative → usable lines | First decision |
| --- | --- | --- | --- |
| [No More Room in Hell](https://playbound.club/games/no-more-room-in-hell) | 1920 × 620 → 620 | [1920 × 1080 → 1080](https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/games/no-more-room-in-hell/shot-451fd20a43d51def.webp) | Preview side by side first. Reject a busy HUD, spoilers or obscured subjects. |
| [Counter-Strike Source](https://playbound.club/games/counter-strike-source) | 1920 × 620 → 620 | 1024 × 578 → 576 | Keep the hero. The screenshot filename overstates its dimensions. Seek a larger official original. |
| [Descent](https://playbound.club/games/descent) | 1920 × 620 → 620 | 640 × 400 → 360 | Keep the hero. Review alongside DXX-Rebirth. |
| [OpenRA](https://playbound.club/games/openra) | 1200 × 630 → 630 | 600 × 350 → 337 | Seek a project master. Keep separate mod artwork intact. |
| [RollerCoaster Tycoon](https://playbound.club/games/rollercoaster-tycoon) | 1272 × 996 → 715 | 1024 × 768 → 576 | Check the park and UI at TV size. Keep the original if clearer. |
| [Wing Commander Reloaded](https://playbound.club/games/wing-commander-35th-anniversary-edition/editions/wing-commander-reloaded) | 1277 × 751 → 718 | 1055 × 780 → 593 | Seek an exact project source. Verify no art from the RTX edition appears. |
| [DXX-Rebirth](https://playbound.club/games/descent/editions/dxx-rebirth) | Inherited 640 × 400 → 360 | Project logo 500 × 200 | Show the mark without enlarging it. Keep the inherited fallback. |
| [OpenRA Crystallized Nexus](https://playbound.club/games/openra/editions/crystallized-nexus) | Inherited 600 × 350 → 337 | Project header 1536 × 1024 → 864 | Keep the project illustration intact at launch. |

### Pilot disposition after live review

The separate signed-in admin inventory returned 853 public entries including virtual editions, 462 linked entries and zero entries with a missing selected image. All 17 distinct originals checked around this pilot loaded. This was a targeted check. Other URLs can still fail. No private export was saved.

- **Keep** the Steam illustrations for No More Room in Hell, Counter-Strike and Descent. The alternate No More Room screenshot has more pixels but places a bright combat scene behind the title. The other alternatives give less detail. Keep the publisher OpenRA montage and RollerCoaster Tycoon park shot. Contain unusually wide or narrow launch artwork so important edges survive.
- **Replace** the [Reloaded menu image](https://img.itch.zone/aW1nLzI5MTc4ODQxLnBuZw==/original/w8UrP6.png) with the [existing project hero](https://img.itch.zone/aW1nLzMxNDEzMTA0LnBuZw==/original/f6W5xk.png) already used by this edition. The title and ships identify the game. Use the same external reference without copying or republishing the image. Git retains the prior URL. No change to poster selections.
- **Link** the [DXX-Rebirth project](https://www.dxx-rebirth.com/) [logo](https://www.dxx-rebirth.com/logo.png) in its own role. Keep the inherited wide in the inventory. The launcher and website preserve screenshot numbers and trailer priority. At launch the logo sits above the text on a PlayBound background.
- **Link** the [Crystallized Nexus announcement](https://www.moddb.com/news/a-new-name-the-same-vision-a-bigger-universe) [header](https://media.moddb.com/images/mods/1/15/14166/Header4.png). Both project references loaded in local launcher previews at 960 × 540. Neither is bundled or rehosted. These additions are outside the earlier inventory counts. Removing the link restores the earlier fallback.

### Artwork decision record

The [linked index](../platform/src/lib/artwork/links.json) holds the selected URLs and native dimensions. The pilot uses existing external references. Redistribution rights remain unverified for every entry. No source has been copied into the catalog. The earlier table records the compared dimensions, and the Reloaded decision above retains the previous reference.

| Entry | Wide or logo decision | Poster decision |
| --- | --- | --- |
| No More Room in Hell | Keep Steam 224260, 1920 × 620. The alternate puts combat behind the title. | Keep the 600 × 900 reference pending a sharper source. |
| Counter-Strike Source | Keep Steam 240, 1920 × 620. The station screenshot loses usable detail. | Keep the 600 × 900 reference pending a sharper source. |
| Descent | Keep Steam 273570, 1920 × 620. The cockpit screenshot contains a HUD. | Keep the 600 × 900 reference pending a sharper source. |
| OpenRA | Keep the publisher montage, 1200 × 630. Seek a larger master. | Needs a verified poster source. |
| RollerCoaster Tycoon | Keep Steam 285310, 1272 × 996. Fit the park view without clipping its edges. | Keep the 600 × 900 reference pending a sharper source. |
| Wing Commander Reloaded | Replace the menu with the 1055 × 780 project illustration. Keep both title lines. | Needs an edition-specific poster source. |
| DXX-Rebirth | Keep the inherited fallback and the project logo at up to 500 × 200. | Needs an edition-specific poster source. |
| Crystallized Nexus | Keep the project header at 1536 × 1024, with the full composition visible. | Needs an edition-specific poster source. |

### Implementation and approval

- [x] Refresh **Admin → Games → Game and edition artwork**. Reconcile the pilot with the live inventory. Prioritize confirmed wrong or missing images and repeated load failures ahead of this list. Within each group use game installs for reach. The parent count cannot establish edition popularity.
- [x] Check the seven pilot wides and four available linked posters through the [six previews](../platform/src/components/admin/ArtworkPreview.tsx). All 66 previews matched the expected source dimensions. A center crop of the Counter-Strike panorama loses both faces. Portrait crops cut off part of the OpenRA and Reloaded marks. Keep these references in their wide roles.
- [x] Test all eight launch screens, including the project logo, in Chromium using the packaged renderer with a local harness at 960 × 540, 1440 × 620 and 680 × 420. Each image decoded, the page fit horizontally and the dismiss button stayed in view. The first Reloaded preview hid the lower lettering under a gradient. At aspect ratios below 1.55 the launch screen now puts the illustration beside the title on a solid background, with a stacked fallback on tall, narrow windows. No game card layouts changed.
- [ ] Check the final artwork on actual player devices across Home, game details, Library and game startup before expanding beyond this pilot.
- [x] Record **keep**, **replace** or **needs source** for each role, with source, permission, dimensions, previous reference and preview evidence. Check at most eight distinct eligible originals per batch. Skip signed or unsupported URLs. Keep private exports out of Git.
- [x] Preserve the full poster or narrower illustration beside the game and edition labels. Use scale-down for these files and logos. Keep wide panoramas contained.
- [ ] Confirm usage rights before any new asset redistribution. Source missing edition posters from authorized project or publisher references.
- [ ] Apply approved links through the [server projection](../platform/src/lib/artwork/linked.ts). Check exact title, product, cover path and edition ID. Manually verify host or query-only changes because pathname matching can miss those. For catalog edits use the admin editor or reviewed catalog wave. Use the [existing storage path](playbound-experience-rollout.md#artwork-delivery-and-storage) for authorized uploads.
- [x] Check [launcher fallback order](../launcher/services/launchArtwork.js) with installed references, stale catalogs, missing images and an offline restart. The [artwork tests](../launcher/services/launchArtwork.test.js) cover legacy edition identifiers, bad media references and edition-specific posters. The [restart check](../launcher/scripts/smoke/library-restart.spec.js) verifies that the title, edition and dismiss button remain usable when both image requests fail.
- [ ] Check thumbnail sizing on actual devices and record cold and warm game launch timing before widening the batch. The offline test uses inert files and does not measure game startup.

**Exit** · Eight documented dispositions, before/after evidence for every replacement, zero wrong editions or blank screens, no new image-host wildcard. Expand to the remaining inherited and unmeasured sources, then weak posters by reach. Revert an individual reference if it regresses. Use `PLAYBOUND_WIDE_ART=0` for a wider incident while catalogs refresh.

## 2 · Finish the original party and discovery pilot

The [shared library](library-and-party-ui.md), filtered picks, exact-build matching, plans, native calls, PC preparation and private replay are already in source. Test the connections between them before adding more controls.

| Existing path | Remaining work and release proof |
| --- | --- |
| Discover, Editions and Search → Pick for us | Preserve filter counts, order, device eligibility, Undo and selection on return. Keep current cards. Check that a party-size filter never implies verified ownership. Suppress automatic trailers during calls and reduced motion. |
| Play together → schedule or invite | Test three friends, incompatible builds, changed rosters, limited seats, a full room and interrupted delivery. Retry only missing invitations. Surface the first actual blocker using the same readiness result on both clients. |
| Home → Prepare on PC | Keep the online device picker and two-minute confirmation for review. Test Maybe, Going, cancellation, stale editions and offline devices. No silent install, auto-join or microphone activation. |
| Party → voice and sharing | Reuse the [Nucleas panel](nucleas-party-media.md) and current entitlements. Start with voice disabled and mics off. Test leader enablement, mute, push-to-talk, hot-plug, sharing, reconnect and leaving with two accounts on two networks. |
| Last session → Play again | Keep visibility owner-only. Resolve the exact published edition again. An unavailable edition leaves history readable without a misleading launch action. Test mod update, edited files, rollback and repeat update. |

**Exit** · Run the [pilot acceptance checks](playbound-experience-rollout.md#acceptance-checks) on web and a packaged Windows build. Record failures by client and edition. Fix shared decisions once in platform APIs or shared modules. Verify the packaged launcher includes them. Leave campaigns, subscription rights and privacy choices intact.

## 3 · Extend Control Center and controller navigation

The [current center](../launcher/renderer/experience.js) already has Playing now, Switch, preview, downloads, device metrics, controller help, achievements and customizable sections. [Friend View](../launcher/renderer/overlay.js) hosts it inline. Keep that single destination and the player's hidden, pinned and reordered sections.

- [x] Build the compact running-game header and contextual actions described above. Reuse the existing friend list, party panel, guide, achievements and downloads. Keep secondary tools one level down. Give widgets stable IDs and migrate saved ordering before changing headings.
- [x] Preserve F9, focused dual bumpers, the configurable desktop overlay shortcut and [browser game controls](launcher-controller-and-browser-play.md). Add hold **Back** for Home in launcher navigation, honoring swapped buttons. Show a hold indicator. Never discard a draft, exit a game or override browser **Esc**. Add **Paste** to the controller keyboard only on explicit action in an eligible PlayBound field. Never log or retain clipboard contents.
- [ ] Trial an optional, remappable background controller shortcut with conflict detection, per-game disable and keyboard fallback. Wait for buttons to release on transitions. Restore the correct window, focus and scroll position. [Windows background input](https://learn.microsoft.com/en-us/gaming/gdk/docs/reference/input/gameinput/interfaces/igameinput/methods/igameinput_enablebackgroundinput?view=gdk-2610) does not establish exclusive control over a separate game. If input leaks, keep the shortcut disabled for that path.
- [x] Route existing notifications through one policy. Offer **All**, **Priority only** and **Do not disturb**, with a per-game override and **Until I quit**. Default to existing preferences. Priority includes calls and time-sensitive party actions. Deduplicate by event ID, keep muted items in the inbox, expire stale actions and hide private text during sharing. Never steal focus.

Local checks covered duplicate delivery, expired actions and releasing native notifications on account, call and alert policy changes. A focused launcher uses its own toast. A minimized one routes invitations to the tray when enabled. Live screen sharing and the operating system’s own notification history still need device checks.

**Exit** · Ten open/close cycles each on keyboard, Xbox-style and swapped controls, with browser, windowed and borderless games. Check disconnect, sleep, second monitor and an exclusive-fullscreen fallback. Zero stray inputs, lost drafts or stuck push-to-talk. Fall back to switching windows where the overlay cannot display. Games may continue running.

## 4 · Pulse performance and private session results

[Pulse already limits transfers](../launcher/services/transferPolicy.js). [Game metrics](../launcher/services/gameMetrics.js) already takes an on-demand three-second Windows sample for a tracked process with PresentMon installed. Keep that option. The new work is a sustained, optional display and trustworthy summary.

1. **Measure overhead first.** Compare the current build, new build with HUD off and HUD on for the same scene and settings. Record idle and hidden CPU, GPU, memory, frame times, launch delay and active workers. Stop hidden previews and redundant timers. Preserve [Electron background throttling](https://www.electronjs.org/docs/latest/api/structures/browser-window-options) and required call, download and controller work.
2. **Offer Off, FPS, Graph or Details.** Start off. Use one cancellable [PresentMon console](https://github.com/GameTechDev/PresentMon/blob/main/README-ConsoleApplication.md) capture for the verified game PID and primary swap chain. Use bounded samples, a low-rate UI refresh, position, opacity and contrast controls. Reuse available device sensors. Show missing readings as unavailable. Keep the HUD click-through while playing. Stop capture on exit, opt-out, process loss or account change.
3. **Summarize honestly.** Label presentation rate and frame times. Compute average FPS from valid intervals over measured time. Show duration and coverage. Omit percentile claims from brief samples. Hide stale measurements after a build, hardware, resolution or settings change. Keep data local and clearable by default.
4. **Connect to [Will This Game Run](../platform/src/components/hardware/GameHardwareCompatibility.tsx).** Separate measured results on this PC from requirement estimates. Reuse the same definitions on both surfaces. Any private sync or aggregate contribution needs explicit consent, minimum data, deletion and cohort quality rules before enablement. Never upload raw traces or process paths.

The display now keeps one capture and one window when changing mode, corner, background or FPS color. The [hidden HUD test](../launcher/scripts/check-pulse-hud.cjs) completed ten sessions, using simulated frames and exactly one capture per session. No HUD windows remained after closure. Main-process private memory measured 72 MiB after the first close and 73 MiB after each of the next nine. This excludes actual tracing and game performance.

### Local launcher measurements

The [launch check](../launcher/scripts/check-launch-cost.cjs) compared the previous and updated unsigned 0.3.317 archives in both orders and checked the final layout on the same Windows PC, using fresh profiles and the same local SVG. Each row covers one first launch screen and five repeats. Times are milliseconds from a test launch message through a second animation callback. Each resource column gives the median of five one-second readings across four Electron processes. Visible samples follow the six screens. Hidden samples follow hiding the launcher window. No controller, game, call, transfer or FPS capture was active.

| Run order | Build | First screen | Repeat median | Visible CPU | Hidden CPU | Visible private MiB | Hidden private MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Before this pass | 29 | 25 | 0.23% | 0.16% | 396 | 388 |
| 2 | Current | 24 | 24 | 0.20% | 0.16% | 423 | 416 |
| 3 | Current | 12 | 24 | 0.18% | 0.12% | 420 | 418 |
| 4 | Before this pass | 12 | 25 | 0.21% | 0.16% | 422 | 419 |
| 5 | Final illustration layout | 12 | 24 | 0.26% | 0.16% | 374 | 360 |

Hidden memory differed by 28 MiB in the first pair and 1 MiB in the reversed pair. These runs do not establish a regression or saving. The previous archive already contained the initial artwork work. The last row is one additional sample after the side-by-side illustration change. It uses the same local SVG as the first four runs. A separate visible game benchmark is still required for real startup time, GPU use and FPS impact.

**Proposed gate** · On a lower-end and a midrange PC, repeat the same scene five times per mode. No collector when off, no residual worker after exit and no sustained memory growth over ten sessions. Target ≤2% median FPS loss and ≤5% increase in 95th-percentile frame time with the HUD on. Repeat noisy comparisons. If impact persists, retain manual sampling and hold the HUD.

## 5 · Updates, storage and optional enhancements

An isolated Windows utility test used temporary files and a mocked shell. It checked installed-only visibility, rechecking at click time and rejecting an arbitrary file path. No vendor program or Steam utility was started.

Local tests covered [preserving player edits across an update, rollback and second update](../launcher/services/autoUpdate.test.js), [interrupted mod updates](../launcher/services/modUpdateInterruption.test.js) and [checkpoint recovery](../launcher/services/modRollbackIntegration.test.js). These use temporary folders. No installed game was changed.

| Order | Extend what exists | Gate |
| --- | --- | --- |
| 5a | Add **Updates available** and **Update all eligible** to Downloads using the [existing updater](../launcher/services/autoUpdate.js), schedule, queue, speed limits and Pulse. Preview sizes and explain skipped items. | Skip running games, modified files needing review and store-managed installs. Respect existing preferences. Test low space, cancellation, interrupted updates and recovery. |
| 5b | Expand free space into a per-drive breakdown and preview of reclaimable PlayBound cache. Follow with moving eligible managed installs. | Show exact bytes and require confirmation. Exclude saves, mods, custom art and unknown files. Copy, verify and switch before offering source removal. Prove recovery after interruption and an offline restart. |
| 5c | Surface existing display controls and reversible hardware profiles. Offer installed handheld vendor utilities and [Lossless Scaling](https://store.steampowered.com/app/993090/lossless_scaling) only on compatible devices and display modes. | Open the installed utility on request. Preserve user settings, avoid competing hotkeys and verify restore after sleep or failed launch. |
| 5d | Evaluate native DLSS, FSR and XeSS options first. Keep [OptiScaler compatibility](https://github.com/optiscaler/OptiScaler/wiki/Compatibility-List) and library replacements in separate title-by-title research. | Require exact build evidence, permitted distribution, explicit opt-in, no protected multiplayer and tested rollback. Use [catalog fixes](launch-fixes.md) or the existing edition enhancement mechanism. Test existing installs, overrides, offline and revoked recipes. |

**Outside this rollout** · Universal injected overlays, forced game suspension, Windows automatic sign-in, direct battery or power-limit control and messaging through a closed Steam client. Keep the non-injected overlay and vendor tools as the supported first steps.

## Release sequence and evidence

Ship each numbered section independently after review. Start with the art-only batch. Follow with shared party fixes, then the desktop controls, then opt-in performance. Split updates, storage and graphics into separate changes. Release compatible server responses before clients. Keep existing switches in the [runbook](playbound-experience-rollout.md#independent-rollout-controls), with independent opt-outs for new background input and metrics. Preserve old clients and local preferences on rollback.

**Original baseline** · 34 platform tests passed for artwork, image hosts, discovery, catalog projection, rollout and last session. 73 launcher tests passed for artwork, controllers, party preparation and state, updates, transfers, display history and metric parsing.

Four browser smoke suites passed with local fixtures. They covered [trailer playback, reduced motion and call interruptions](../platform/scripts/smoke-hero-media.cjs), [gallery fallback and private replay](../platform/scripts/smoke-linked-artwork.cjs), [discovery and admin artwork exports](../platform/scripts/smoke-discovery-pick.cjs) and [party plans and invitations](../platform/scripts/smoke-party-plans.cjs). These checks cover the starting point. The expanded local pass includes 205 platform tests and 286 launcher tests (208 core, 52 mod and 26 graphics, media and transfer checks) plus the [Control Center and party fixture](../launcher/scripts/check-party-experience.cjs). The [Pulse HUD check](../launcher/scripts/check-pulse-hud.cjs) also passed with simulated frame data in Electron on Windows. The temporary signed Intel PresentMon Console 2.6.1 failed to start tracing against the test process. The launcher reported the access restriction without exposing process paths. No Windows permissions were changed. Real two-player checks, hardware measurements and release verification remain open.
