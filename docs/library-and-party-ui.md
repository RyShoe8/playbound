# Library and multiplayer experience

The website and launcher use the same cover grid, recommendation ranking and shelf synchronization code in `platform/public/library-owned`. The launcher copies these modules at packaging time. Keep the packaged list in `launcher/electron-builder.js` current when adding shared modules.

## Account preferences

Deploy the platform with `/api/library/shelf` before distributing the desktop update. The endpoint uses the existing authenticated web session or launcher token and stores preferences in `libraryshelves`, separate from installation records. No catalog migration or additional service key is required.

- A game can have a favorite flag and one named collection. Empty collection names and false flags are deliberate changes. Older devices importing local data must preserve both.
- Layout and alphabetical order belong to the device. The launcher keeps signed-out preferences local.
- Only changed fields travel on writes. Two devices changing the same field use the last write accepted by the server. A first import fills missing fields only.
- Local edits are queued while offline. Reopening the library, returning focus or reconnecting retries pending changes. The service accepts 100 changes per request and up to 10,000 game records per account.
- Favorites and Collections filter the games available in the current library. Marking a game never grants a license or installs it.
- The home recommendation rail consumes the existing availability response. It does not publish an activity, start a party or infer permission to join. Ranking favors online friends playing a game and games shared with online friends, then recent genres and activity.

## Release checks

1. Run the library shelf route tests with an isolated MongoDB instance and the launcher test suite. Run the shelf, library-import and party-versions Electron tests serially.
2. Use one test account on the website and packaged launcher. Favorite a game on the site and open Favorites in the launcher. On a second device, change the collection while the first device removes the favorite offline. Reconnect and confirm both changes survive.
3. Switch accounts and verify the original user's favorites, collection labels and friend activity disappear. Keep the first account's pending data for its next sign-in.
4. Check artwork, touch targets and focus on a phone and with a controller. In a party with a missing mod, verify that readiness and the corrective action remain visible. Verify the chat and player shortcuts and the host settings disclosure.
5. In a packaged build verify that the shelf stylesheet and both shared modules load without a source checkout. Compare offline launch and signed-in navigation after update.
