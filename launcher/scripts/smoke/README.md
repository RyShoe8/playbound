# Launcher smoke test

Run `npm run test:smoke` from `launcher/` after `npm ci`. It uses the installed Electron binary; no separate browser download is needed. Headless Linux requires `xvfb-run` and Electron's system libraries.

The test loads the real `bootstrap.js`, `main.js`, renderer modules and preload/IPC bridge. It opens Home, Friends and a game detail page, clicks Install and Uninstall, and checks both the rendered state and a temporary installation marker. Renderer exceptions, preload failures, main-process failures and crashes fail the test.

Catalog/account responses and the install step are substituted at registered IPC handlers. Install writes a real game folder and `installed.json` record instead of downloading; **uninstall is not substituted**: the real `uninstall` handler runs (its confirmation dialog is answered automatically) and the test checks the folder and the library record are both gone. No real game download, extraction, executable launch, authentication or multiplayer connection is tested. Those still need their existing unit/integration tests and game-specific validation.

Each run creates its own temporary Electron profile and games directory. Background fetches return offline fixtures, renderer HTTP requests are blocked, and protocol registration, login startup settings and global shortcut registration are disabled. No production token or database is used. The test entry is outside the packaging allowlist.

`test-results/` contains a screenshot, trace and logs; inspect traces with `npx playwright show-trace <path-to-trace.zip>`. Repository checks upload these on failure. Windows build orchestration and macOS/Linux build preparation run this test before packaging, and fail the build if it fails.

Party state lives in `renderer/partyStore.js`. Reads carry a token from the start of the request (including prefetches); only the store accepts responses. Local actions invalidate older reads, preserve unknown/temporarily empty responses and settle optimistic updates without rolling back later changes. `renderer/partyStore.test.mjs` covers response ordering, rollback, leave, account changes and install-return behavior.

`party-versions.spec.js` clicks the real party mod-update action through preload/IPC. Its fixture publishes an updated version only after forced library sync finishes. It checks that an exact match removes the warning, updating past the host retains the new warning, and failed sync leaves the action retryable. Game downloads, server comparison and multiplayer Join are not exercised by this fixture.

`recovery.spec.js` substitutes only game process creation with short-lived real
child processes. The main launch path observes two early exits, offers its
recovery prompt, disables graphics only for the selected edition and resets
the counter after a successful retry. It checks telemetry, untouched game
settings and preservation of a preference changed while the prompt is open.
This validates orchestration; it does not establish native game compatibility.

`input-choice.spec.js` supplies documented controller support without a registry
entry or controller feature tag for testing, ready and published games. Compact
launch details fetch the full controls through preload/IPC, show the chooser,
and forward the selected method to the launch handler. Native game execution is
substituted; physical controller behavior is not certified by this test.

Resizing smoke coverage opens the main screens signed in and signed out at 1440, 1200, 1024 and 900 pixels wide. It checks the scrolling content itself for overflow, and uses a populated server list with long names, map names and IPv6 addresses to catch overlap with the multiplayer sidebar. Wide tables remain keyboard-focusable and scroll inside their own panel.
