# Fullscreen browser games and controller navigation in PlayBound

**Local implementation and release checklist**

## What you can try in this build

- In the regular launcher, press a direction on a standard gamepad. Navigate with the D-pad or left stick, scroll with the right stick and click the sticks to step through controls in order. View returns to navigation. X / Square opens search. Press both bumpers for Control Center.
- Open PoolSim and choose **Play Now**. Press **Esc**, hold **Menu / Options** for 0.7 seconds or move to the top edge and wait. **Resume** keeps the same page loaded. **More → Send Esc** passes Escape through to the game. **Close game** asks before leaving PlayBound's game view. The match may keep running while the frame is open.
- Under Settings you can disable launcher navigation, swap the confirm and back buttons, change the game shortcut to View / Create and adjust its hold duration. TV Mode remains optional.
- Browser data is stored locally for each account and game. For older saves, look under **How to play → Open previous web player**. That player uses the existing shared web storage. The new player does not copy old sign-ins or saves.

### Verification status

Windows Electron tests exercise an offline PoolSim fixture, reopening local storage, Escape, close confirmation, returning to the launcher, saved Library actions, filter menus and simulated gamepad navigation. The guest shortcut timer and the frame signal are tested separately. The remaining sections describe the rollout target. They include checks and follow-up work beyond this local build.

Before releasing, check physical controllers, live sites, two-player invitations, game-specific input conflicts, performance, recovery across operating systems and the remaining accessibility cases. Third-party sites, native file pickers and other apps can still require a mouse or keyboard. A controller can navigate PlayBound even when a particular game has no controller support. Browser play does not add matchmaking or a way to restore arbitrary live matches. Scoped storage clearing, title-by-title rollout controls and a controller pointer for third-party pages remain follow-up work.

## Original plan

The first proof is a complete trip from the regular launcher into PoolSim and back with a controller. The player can do the same with a keyboard or mouse. The launcher stays open, the original game cards stay intact and the player returns to the same place. Make the same controls work throughout PlayBound before calling it controller-ready.

## 1. Player experience

1. Connect a controller before startup or at any time. The first intentional input shows a focus ring and the correct button hints. Stay on the current page with the current window size. No setup screen, driver install or TV Mode switch.
2. Select **Play Now**. A browser game opens fullscreen on the launcher's display, without a title bar, sidebar, address bar or persistent controls. Show a brief, dismissible hint while loading. “Esc or hold Menu / Options for game controls.” Make it available again in Help.
3. Press **Esc**, hold **Menu / Options** for 700 ms, or move the pointer to the top edge and dwell. Reveal a PlayBound frame with the game's title and **Resume** focused. The game stays loaded. Show the frame during loading and errors on demand too.
4. Choose **Resume**, press Esc again, or press B / Circle to hide the frame. Return focus to the game after the opening buttons have been released. A held button must never generate a second action.
5. Choose **Close game** to end only that session. If a match or unsaved progress may be lost, ask “Leave this game? Your progress may be lost.” Default to **Keep playing**. Return to the previous launcher view, scroll position, focused item, filters, display, maximized state and TV preference. Neither Esc nor the controller shortcut ever quits PlayBound.

**Proposed frame**

```text
PoolSim                                           [ Resume ]  [ More ]  [ Close game ]
┌────────────────────────────────────────────────────────────────────────────────────┐
│                        Same game session, no reload                                │
└────────────────────────────────────────────────────────────────────────────────────┘
```

Keep **Windowed / Fullscreen**, **Open in browser**, **Send Esc to game** and **Reload** under More. Confirm reload during play. Explain that opening in the system browser starts a separate page and live state or sign-in may not transfer. Never imply that an online match is paused. Keep the frame open until dismissed. When the frame is open, the next confirm is always safe. Handle pointer lock, a game's own HTML fullscreen, a disconnected controller and a hung game process. Touch users get a reveal handle. If fullscreen fails, leave a usable framed game with an exit.

### Default controls

| Input | In the launcher | In a browser game |
| --- | --- | --- |
| D-pad or left stick | Move focus by direction | Belongs to the game |
| South button, A / Cross | Activate the focused item, enter edit mode | Belongs to the game |
| East button, B / Circle | Cancel the innermost control, close the top layer, then go back one page | Belongs to the game. In the frame, resume or go back one level |
| Right stick | Scroll the focused pane without changing selection | Belongs to the game |
| Left / right bumper | Previous / next tab where available | Belongs to the game |
| Both bumpers | Keep the existing Control Center shortcut. Delay individual bumper actions until the chord is ruled out | No launcher shortcut while the game owns input |
| Menu / Options | Open contextual actions where available | Hold 700 ms to reveal the frame. Short presses remain available to the game |
| Esc | Cancel or back out of the current layer | Show frame. Esc in a submenu dismisses that submenu first |
| Mouse / keyboard | Continue normal use immediately | Top-edge dwell also reveals the frame |

These are proposed defaults. Offer remapping, a hold-duration option, swapped confirm/back and a controller navigation off switch. Preserve existing opt-outs. Use physical button positions and device-specific labels where known. Never rely on the Xbox Guide or PS button, which the OS may reserve. A button used to reveal the frame must be tested for conflicts with each game.

## 2. What to reuse

| Existing code under `launcher/` | Starting point and change |
| --- | --- |
| `renderer/experience.js`, `renderer/experience.css`, `services/playExperience.js` | Controller preference already defaults on. Normal browsing is gated by TV Mode, the overlay or a panel. Extract the input loop, focus logic and keyboard. Preserve F9, F10 and TV layout. Do not call `setTV(true)` to start a game because it navigates to Library. |
| `renderer/boot.js`, `renderer/gamepadBridge.js`, `preload.js` | Keep connection reporting, history and existing game mappings. Launcher navigation should not start a virtual pad, require ViGEm or inject system-wide input. |
| `renderer/views/detail.js`, `services/webPages.js`, `renderer/webPages.js`, `main.js` | The local Play Now work already bypasses installer polling for eligible browser-only titles. Currently a general web panel handles HTTPS pages. Introduce an explicit game session so stores, help, sign-in and checkout never become fullscreen games by accident. |
| `renderer/hlsVideo.js`, `renderer/experience.js`, `services/playExperience.js` | Reuse trailer suspension, player preferences, history and activity signals. Keep game sessions separate from native executable discovery and window fitting. |
| `renderer/views/friends.js`, `renderer/partyGameEligibility.js` | Route supported party starts through the same game session as solo play. Preserve edition identity, party eligibility and approved join destinations. |
| `renderer/views/catalogToolbar.js`, `renderer/cards.js`, `renderer/views/library.js` | Keep card layout, filters, counts and actions. Provide stable focus targets for cards and their individual actions, including menus currently available on hover. |

The local browser-launch changes are a prerequisite and still need review and release. This plan does not assume those changes are installed on players’ PCs.

## 3. Build in this order

### Phase 0 — Prove the two difficult input cases

Build a disposable Electron test with a trusted launcher, an isolated game surface and an offline test page that logs key events and Gamepad API reads. Test the Electron version actually packaged by PlayBound.

- Verify that one Esc press reaches the trusted frame when the game has focus, captures the pointer, owns HTML fullscreen, is loading or stops responding. Capture both key edges with [Electron's before-input-event](https://www.electronjs.org/docs/latest/api/web-contents#event-before-input-event). Ignore repeats. Forward one deliberate Esc only via the explicit game command. Test the native close gesture, including Alt+F4, separately from app Quit.
- Verify that the launcher can detect the controller shortcut while the game owns focus. The current loop stops on blur. A connected controller may first become visible after a button press or stick movement, as described in [MDN's Gamepad API guide](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API). Test cold start, hot-plug, disconnect and reconnect.
- A web game can poll the same physical pad independently. Moving focus or preventing a keyboard event cannot guarantee exclusive gamepad access. Record what the game actually receives during the shortcut and while navigating the frame. If the host cannot see the shortcut, prototype a read-only, foreground-only controller listener in a trusted process. If the game still reacts to frame input, test suspending the guest or a supported game-specific pause/input hook. Check whether it disrupts multiplayer. Do not ship that title as controller-safe until both directions pass.
- Validate a second shortcut for conflicting games and an independent mouse exit. Avoid system-wide key hooks and remote-page access to the launcher. Ship keyboard and mouse recovery even if a controller is lost.

**Exit test** — Using the same controller, open and dismiss the frame ten times, close the game once, and select another launcher item. No phantom clicks, unintended shots, launcher commands during play, unexpected reloads or stuck focus. Repeat with keyboard only. Prove this before building the rest of the frame.

### Phase 1 — One controller navigation system

Extract a controller input module and a focus manager from `renderer/experience.js`. Feed semantic actions into the same handlers used by mouse and keyboard. Keep a single active input owner across the main window, Friend View, pop-outs, game frame, overlays and streaming.

- On startup, enumerate known controllers and listen for connection changes. Prefer a standard mapping, then a verified device profile. A wheel, HOTAS, virtual duplicate or remote guest must never take over the launcher. Let the first intentional local input claim navigation. Support changing controllers without restarting. Keep mouse and keyboard usable concurrently.
- Start focused polling only when needed. Stop when disabled, unfocused, hidden or disconnected. Keep only the tested frame shortcut monitor alive while a browser game owns focus. Reset held buttons and stick state on every ownership change. Require neutral before rearming confirm, back or shortcuts. Use dead zones, hysteresis and repeat only for movement.
- Resolve the foreground window first, then the top confirmation, keyboard, dialog, popover, drawer or page. Keep focus inside that scope. On dismissal restore the opener. On a page change use the existing history stack and restore a stable item ID. If the item disappeared, pick its nearest valid neighbor. At the root, Back never exits the app.
- Define directional neighbors for the sidebar, top bar, tabs, grids, lists and action groups. Use geometry only as fallback inside the active region. Avoid measuring every card on every poll. Keep focus visible under sticky headers and through filtering, virtualization, background refresh and lazy rendering. Add clear focus outlines in desktop, compact and TV layouts.
- Extend the search keyboard to text fields, chat, filters, numeric settings and multiline inputs. Support editing, punctuation, deletion, Done and Cancel. Preserve draft text and validation. Use a secure system input surface for credentials. Do not log entered text. Add slider, select, tab, checkbox, menu, scrolling, drag/reorder and context-menu equivalents. Confirm purchases, sending, deletion and uninstall explicitly.

**Exit test** — From an ordinary window, reach Home → Games → search → filter → card → details → Back without mouse, keyboard or TV Mode. Repeat with a pad attached before launch and a pad attached after launch. Confirm the prior filter, scroll position and focus are restored.

### Phase 2 — Fullscreen browser game host

Add a main-process browser game session service and a trusted launcher frame. Prefer [WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view) attached to the existing launcher window. Keep the ordinary page viewer for non-game links. The game surface sits above launcher HTML, so reserve space for the trusted frame by changing the child view's bounds. Do not place an HTML overlay behind a native child and expect it to receive clicks.

| Session state | Behavior |
| --- | --- |
| Idle → Loading | Accept a game slug and optional edition or validated party reference from the trusted launcher. Resolve eligibility and the destination in the main process. Capture return state once. Start fullscreen, show a cancellable loading state, suspend covered trailers and reject duplicate launches. |
| Loading → Playing | Confirm the expected top-level destination loaded, hand focus to the game, hide the frame and show the shortcut hint briefly. Treat page readiness separately from an actual match starting. |
| Loading / Playing → Frame | Keep the same game instance and fullscreen window. Move input to PlayBound, release pointer capture, reveal controls and focus Resume. Route the actual close command only to this session. |
| Frame → Playing | Restore bounds and focus without navigating or reloading. Ignore held buttons until neutral. |
| Loading / Playing → Error | Offer Retry, Open in browser and Close game. Keep recovery controls outside the game process. Do not count failed loads as play. |
| Frame / Error → Closing → Idle | End presence and timers once, detach the child, explicitly close its web contents, restore the window and focus, then release trailer suspension. Handle stale events by session ID. |

**Window behavior.** Record prior fullscreen, maximized state, normal bounds, display, TV mode and Friend View origin. Respect asynchronous [fullscreen transitions](https://www.electronjs.org/docs/latest/api/browser-window#winsetfullscreenflag). Recalculate child bounds on window or display changes, including scaling and monitor removal. Return to the closest available display if the original is gone. A normal close gesture during a game enters the game's close flow. Explicit app Quit, OS shutdown and an approved update follow the app lifecycle. Handle renderer crashes, navigation failures and app restarts without a blank fullscreen window. [Electron documents explicit child cleanup](https://www.electronjs.org/docs/latest/api/base-window#resource-management).

**Trust boundary.** Expose narrow commands such as start, show frame, resume and close. Validate the exact sender, main frame, arguments and current session in the main process. Accept no arbitrary destination, JavaScript or native command from a game. Use sandboxing, context isolation, web security, no Node integration, no launcher preload and no account-token injection. Default-deny permissions, unexpected downloads, new windows, redirects and deep links. Allow only necessary, reviewed destinations and capabilities. Show the destination before external handoff. Follow [Electron's security guidance](https://www.electronjs.org/docs/latest/tutorial/security).

**Exit test** — Close during loading, play, network loss and a simulated crash. Repeat from windowed, maximized, TV and compact modes. Verify the launcher process remains alive, its account and navigation are intact, and there is no orphan audio, guest process, input listener, install record or game activity timer.

### Phase 3 — Cover the entire launcher

Maintain an automated inventory against `renderer/index.html`, dynamic routes and secondary windows. Every launcher-owned control needs a controller path. New screens add a controller test alongside their mouse flow.

| Area | Controller-only acceptance journey |
| --- | --- |
| Startup and shared controls | Complete onboarding, navigate the sidebar and header, use global search, notifications, account, settings, updates, feedback and Control Center. Close overlays in reverse order. |
| Catalog | Browse Home, Games, Editions, Mods, Deals and Gear. Change filters and sorting, remove a chip, switch grid/list, open each detail view, move through media and tabs, choose an edition and return. |
| Library and installation | Import and review a library, use a collection, open the queue, choose a version, pause/resume, launch a local title, cancel an uninstall and recover from a failed install. |
| Social | Use Friends, compact Friend View, its pop-out, chat, Play Together, invitations, party setup, event lists/details and RSVP. Check empty and signed-out states. |
| Multiplayer and streaming | Navigate public servers, My Servers, devices, Couch Mode, Remote Play and the companion overlay. Hand control to the game or stream exactly once. A remote participant cannot activate local launcher controls. |
| Other surfaces | Check Multi Pass, developer tools, deep-link prompts, errors, sign-in, account menus and all permission dialogs. Test opening and returning from external software. |

For embedded non-game pages, provide controller scrolling, a visible pointer and click/back controls through the trusted host where supported. Preserve native keyboard and accessibility behavior. Do not automate credentials, checkout or OS permissions. Provide a visible return path for external store clients, OS file pickers and provider sign-in. Record any interaction that still requires another input device. Track controller navigation in PlayBound separately from controller gameplay support in each third-party game.

### Phase 4 — Persistence, presence, parties and performance

- **Saved sessions.** Isolate persistent website storage by local PlayBound account and game, with a separate guest policy. Reuse the same partition on return. Offer scoped “Clear this game's data” with confirmation. Disconnect the session on account change. Existing saves may live in the current shared web partition. Verify continuity with a seeded save before migrating an existing title. If a safe migration is unavailable, retain the legacy route for that profile and explain the choice. Never silently discard progress or copy the whole browser profile.
- **What persists.** Frame → Resume keeps the live page. After closing, only game-supported storage or server saves can restore progress. Do not advertise arbitrary mid-match resume, browser-cookie sharing or cloud backup. Avoid using session URLs as save files.
- **Activity.** Add a browser session source to existing launcher history, Pulse, recent games and friend presence. Use the same game and edition identifiers, privacy preferences and existing 30-second local history threshold. Start after a successful playable load, exclude loading, prolonged hidden time and frame time, stop on close, crash, logout or handoff. Deduplicate by session ID. Label time as game-open time unless actual gameplay is observable. Never treat a web game as a native process or installer.
- **Party joining.** Route solo, library, invite and rejoin through the same host. Prefer a documented room link or invitation supplied by the game. Validate origin, path and expiry. Keep invite tokens out of logs, history and public presence. For PoolSim, test two accounts at the same table. Until that succeeds, offer the real invitation-sharing flow and avoid claiming automatic matchmaking.
- **Performance.** Suspend covered previews and HLS buffering, avoid redundant installer scans and defer nonessential artwork refreshes. Keep party transport, game audio, necessary network activity and exit controls responsive. Do not disable throttling globally or keep unused games preloaded. Use the existing telemetry system for coarse launch, readiness, failure and end events. Do not collect raw URLs, key presses or continuous frame samples in production.

**Exit test** — Verify saves across restart and account separation, privacy-off presence, one history record per qualifying session, correct party destination, and recovery from an interrupted join. Open and close the same game ten times. Compare cold/warm startup, time to usable controls, frame pacing, CPU, GPU, memory and input latency against the existing viewer and a normal browser on the same machine at matched resolution. Use test-only instrumentation. Investigate sustained resource growth or visible regressions before enabling a title.

## 4. Verification and rollout

1. **Automated checks.** Add deterministic tests for button edges, hold thresholds, simultaneous inputs, hot-plug, focus restoration, menu priority, session transitions, untrusted requests and duplicate cleanup. Extend the existing Electron suites in `launcher/scripts/smoke/` for experience, catalog toolbar, browser play, web pages, library import, editions, parties and local overlay. Include an offline game fixture that captures Escape and reads the pad continuously. Simulated input alone cannot prove device support.
2. **Hardware pilot.** Start with Windows, a wired and Bluetooth Xbox pad, DualSense and a Switch-style controller. Include Steam Input on/off, two local pads, a non-gamepad device, no controller, disconnect mid-frame and keyboard/mouse takeover. Verify macOS and Linux with packaged builds before enabling them. Test high DPI, multiple monitors, alt-tab and suspend/resume.
3. **PoolSim first.** Verify fullscreen entry and exit with a real player, join with a second device, check saves, and test gameplay independently of launcher navigation. Do not label PoolSim controller-playable until a complete shot and menu flow work. Verify at least one keyboard-heavy game and one controller-native web game before expanding the default.
4. **Release independently.** Gate desktop controller navigation, fullscreen hosting and browser activity reporting separately. Start with an internal build. Roll out per tested title and platform. Use catalog capabilities for exceptions, never a hardcoded game-slug branch. Roll back to the existing in-app **Play Now** route with **Open in browser** available. Retain saves and settings. No rollback should reactivate installer polling.

**Release blockers** include an inaccessible exit, closing PlayBound instead of the game, input affecting both game and UI, a controller focus trap, lost saved progress, account crossover, duplicate presence, or a material performance regression. A failed browser-game pilot must not block independent improvements to launcher navigation.
