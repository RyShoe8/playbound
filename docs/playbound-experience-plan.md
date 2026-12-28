# PlayBound experience plan

Local implementation · 28 December 2026 · Original source baseline `b42d7b867`

**Finish the artwork pass first.** Then make the same game, edition and party follow the player from discovery to the end of a session. Put in-game actions in the existing Control Center. Keep device-specific tools out of the way until they work on that PC.

The [pilot runbook](playbound-experience-rollout.md) covers existing behavior and rollout switches. This document records the local implementation and open release checks. No production writes or launcher release were part of this pass.

## Implementation checkpoint

| Area | Implemented locally | Remaining verification |
| --- | --- | --- |
| Artwork | Ranked review queue, on-demand screenshot comparison, fit for wide panoramas and title cards, corrected Reloaded art | Confirm final appearance on actual devices and time cold and warm starts. Continue sourcing by reach. |
| Parties | One shared function prioritizes game, edition, mod and version blockers across the website roster, launcher and launch screen | Confirm two real accounts across two networks, voice and entitlement behavior in packaged clients. |
| Control Center | Running game and edition, guide, party, active voice controls, TV Mode in Device, stable layout IDs, alert preferences, Back hold, Paste and optional Windows shortcut | Test physical pads, input leakage, switching displays, real clipboard permissions and voice conflicts. The foreground game can receive the shortcut. Leave it off unless an unused button is available. |
| Pulse | Off by default. Click-through Windows HUD, 60 one-second frame-time samples, optional CPU and RAM, local summary, manual clear and launcher PC check | PresentMon Console was absent on the review machine. Measure real captures, overhead and focus before rollout. GPU sensors stay in Device. No website sync or aggregate measurements. |
| Library | Review eligible game updates, recheck before install, show drive space, confirm cache cleanup, copy a verified eligible edition into the current library and switch its record | Real low-space, interruption and offline tests remain. Copies retain their source. A stopped copy can leave a partial staging directory. Mods continue through the existing separate updater. |
| Graphics | Retain existing presets and history. Offer installed Lossless Scaling and vendor tools when detected at supported locations | Verify on actual hardware. No new graphics library replacements or vendor power settings. |

The Pulse summary is held in memory for this launcher session and is cleared on account change. It requires at least ten seconds of measured intervals and sixty frames. A tracked build or PlayBound display/settings change invalidates it. In-game settings outside PlayBound and hardware changes are not fully observable. The reading is historical and never changes the compatibility verdict.

The shortcut helper watches one opted-in direct game PID while its window is foreground. Hold the assigned button by itself for 0.8 seconds and release. Browser games retain their separate frame shortcut. Voice control conflicts disable the new shortcut. The notification bell keeps messages during quiet periods. Popup previews are suppressed throughout a PlayBound call to protect screen sharing.

## What a player should experience

1. **Choose.** Home shows the current party or next confirmed plan. In a filtered list, **Pick for us** suggests a build. **Play together** checks what selected friends can play. The same recognizable art and edition name follow that choice into the library and launch screen.
2. **Get ready.** Show one next action per player, such as **Install on device**, **Review missing mod** or **Join party**. An offline PC or a changed edition explains why the action is unavailable. A game in someone's library alone never earns a ready check.
3. **Play.** Open Control Center. The running game, edition, elapsed time and **Return to game** stay at the top. The first row offers the relevant party or mic action, guide and performance. A download or invitation only takes space when there is something to act on.
4. **Finish.** A private summary shows time played, the exact edition and any reliable performance measurements the player requested. **Play again** opens that build for review. Dismissing the summary takes one action.

## 1 · Artwork pilot

### Completed inventory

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
| [DXX-Rebirth](https://playbound.club/games/descent/editions/dxx-rebirth) | No own wide or hero | Inspect inherited art | Confirm players can distinguish this edition from Descent. |
| [OpenRA Crystallized Nexus](https://playbound.club/games/openra/editions/crystallized-nexus) | No own wide or hero | Inspect inherited art | Compare with the base game and a sibling that has a hero. |

### Pilot disposition after live review

The separate signed-in admin inventory returned 853 public entries including virtual editions, 462 linked entries and zero entries with a missing selected image. All 17 distinct originals checked around this pilot loaded. This was a targeted check. Other URLs can still fail. No private export was saved.

- **Keep** the Steam illustrations for No More Room in Hell, Counter-Strike and Descent. The alternate No More Room screenshot has more pixels but places a bright combat scene behind the title. The other alternatives give less detail. Keep the publisher OpenRA montage and RollerCoaster Tycoon park shot. Contain unusually wide or narrow launch artwork so important edges survive.
- **Replace** the [Reloaded menu image](https://img.itch.zone/aW1nLzI5MTc4ODQxLnBuZw==/original/w8UrP6.png) with the [existing project hero](https://img.itch.zone/aW1nLzMxNDEzMTA0LnBuZw==/original/f6W5xk.png) already used by this edition. The title and ships identify the game. Use the same external reference without copying or republishing the image. Git retains the prior URL. No change to poster selections.
- **Needs source** for DXX-Rebirth and Crystallized Nexus. Their inherited wides measured 640 × 400 and 600 × 350. Keep the fallback with the exact edition name until a suitable project original is reviewed.

### Implementation and approval

- [x] Refresh **Admin → Games → Game and edition artwork**. Reconcile the pilot with the live inventory. Prioritize confirmed wrong or missing images and repeated load failures ahead of this list. Within each group use game installs for reach. The parent count cannot establish edition popularity.
- [ ] Use the existing [inventory](../platform/src/components/admin/ArtworkInventory.tsx) and [six previews](../platform/src/components/admin/ArtworkPreview.tsx). Check poster, phone, card, launch, ultrawide and TV. Compare subject placement, logo clipping, title contrast and edition identity. Inspect actual Home, game details, Library and launch on web and desktop where available. Keep current card layouts.
- [ ] Record **keep**, **replace** or **needs source** for each role, with source, permission, dimensions, previous reference and preview evidence. Check at most eight distinct eligible originals per batch. Skip signed or unsupported URLs. Keep private exports out of Git.
- [ ] Prefer authorized publisher, store or project art. Preserve crisp pixel art. Avoid artificial enlargement, generated filler and stretching a poster across a launch screen. If no suitable wide exists, fit the poster against a solid brand color with the game and edition label.
- [ ] Apply approved links through the [server projection](../platform/src/lib/artwork/linked.ts). Check exact title, product, cover path and edition ID. Manually verify host or query-only changes because pathname matching can miss those. For catalog edits use the admin editor or reviewed catalog wave. Use the [existing storage path](playbound-experience-rollout.md#artwork-delivery-and-storage) for authorized uploads.
- [ ] Verify [launcher fallback order](../launcher/services/launchArtwork.js), local art, stale catalogs, missing images and offline restarts. Keep thumbnails sized for their surfaces. Never block Play on a fetch. Record cold and warm launch timing before widening the batch.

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
- [ ] Route existing notifications through one policy. Offer **All**, **Priority only** and **Do not disturb**, with a per-game override and **Until I quit**. Default to existing preferences. Priority includes calls and time-sensitive party actions. Deduplicate by event ID, keep muted items in the inbox, expire stale actions and hide private text during sharing. Never steal focus.

**Exit** · Ten open/close cycles each on keyboard, Xbox-style and swapped controls, with browser, windowed and borderless games. Check disconnect, sleep, second monitor and an exclusive-fullscreen fallback. Zero stray inputs, lost drafts or stuck push-to-talk. Fall back to switching windows where the overlay cannot display. Games may continue running.

## 4 · Pulse performance and private session results

[Pulse already limits transfers](../launcher/services/transferPolicy.js). [Game metrics](../launcher/services/gameMetrics.js) already takes an on-demand three-second Windows sample for a tracked process with PresentMon installed. Keep that option. The new work is a sustained, optional display and trustworthy summary.

1. **Measure overhead first.** Compare the current build, new build with HUD off and HUD on for the same scene and settings. Record idle and hidden CPU, GPU, memory, frame times, launch delay and active workers. Stop hidden previews and redundant timers. Preserve [Electron background throttling](https://www.electronjs.org/docs/latest/api/structures/browser-window-options) and required call, download and controller work.
2. **Offer Off, FPS, Graph or Details.** Start off. Use one cancellable [PresentMon console](https://github.com/GameTechDev/PresentMon/blob/main/README-ConsoleApplication.md) capture for the verified game PID and primary swap chain. Use bounded samples, a low-rate UI refresh, position, opacity and contrast controls. Reuse available device sensors. Show missing readings as unavailable. Keep the HUD click-through while playing. Stop capture on exit, opt-out, process loss or account change.
3. **Summarize honestly.** Label presentation rate and frame times. Compute average FPS from valid intervals over measured time. Show duration and coverage. Omit percentile claims from brief samples. Hide stale measurements after a build, hardware, resolution or settings change. Keep data local and clearable by default.
4. **Connect to [Will This Game Run](../platform/src/components/hardware/GameHardwareCompatibility.tsx).** Separate measured results on this PC from requirement estimates. Reuse the same definitions on both surfaces. Any private sync or aggregate contribution needs explicit consent, minimum data, deletion and cohort quality rules before enablement. Never upload raw traces or process paths.

**Proposed gate** · On a lower-end and a midrange PC, repeat the same scene five times per mode. No collector when off, no residual worker after exit and no sustained memory growth over ten sessions. Target ≤2% median FPS loss and ≤5% increase in 95th-percentile frame time with the HUD on. Repeat noisy comparisons. If impact persists, retain manual sampling and hold the HUD.

## 5 · Updates, storage and optional enhancements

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

Three browser smoke suites also passed with local fixtures. They covered [gallery fallback and private replay](../platform/scripts/smoke-linked-artwork.cjs), [discovery and admin artwork exports](../platform/scripts/smoke-discovery-pick.cjs) and [party plans and invitations](../platform/scripts/smoke-party-plans.cjs). These checks cover the starting point. The expanded local pass includes 87 platform tests and 103 launcher tests plus the [Control Center and party fixture](../launcher/scripts/check-party-experience.cjs). Real two-player checks, device tests and release verification remain open.
