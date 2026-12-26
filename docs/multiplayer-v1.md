# PlayBound multiplayer pilot

This branch is for local and isolated staging tests. It adds a public listing reader and a separate first-party room service under /api/v1. The host still runs the game. No new relay, game hosting service, third-party master write, or subscription is enabled.

## Player paths

- In Play Together, Rooms opens a recent public listing in the existing browser. This is a search by title and game, with an edition when known on the website. The player confirms the destination. Identically named matches may need a manual choice. Some games can only open their own lobby.
- A player with a party goes to Party to choose a destination. The website and launcher no longer start a public party from the server list. People can explicitly start a party separately.
- Free Now on a game opens the existing selection for confirmation. The quick availability window respects saved visibility. Ending a manual search pauses the current overlapping weekly window without removing future hours.
- Private alerts are title-level. A watch alone never changes availability, visibility, party membership or room capacity. Suggestions use existing in-app notifications. A click opens a new server search. No seat is held.
- The legacy launcher browser flag and its deprecated multiplayer alias report pickable public directories. Use isMultiplayer for game support and partyLaunchable for Party. Hosted-only games remain in the advanced server index with publicList false.

## Rollout and rollback

| Environment variable | Meaning |
| --- | --- |
| PLAYBOUND_ROOMS_READ | Set to 1 for snapshot discovery. Otherwise the read endpoint returns 404. |
| PLAYBOUND_ROOMS_WEB | Set to 1 with reads enabled to show Rooms on the redesigned site. |
| PLAYBOUND_ROOMS_LAUNCHER | Set to 1 with reads enabled for the new launcher view. Cached activity may delay visibility. |
| PLAYBOUND_ROOMS_DISABLED_PROVIDERS | Comma-separated directory slugs to quarantine on reads and suggestions. |
| PLAYBOUND_ROOM_OFFERS | Unset preserves the legacy matcher, which can create a public party automatically. Set to 1 in staging to **replace** its sweep with room suggestions and expose watch controls. Set to 0 to pause both matchers. This is independent of the Rooms tab. |
| PLAYBOUND_NATIVE_READ | Set to 1 to make pilot authentication and native reads available. Default off. |
| PLAYBOUND_NATIVE_WRITE | Set to 1 with native reads enabled for mutations. Switching off still allows leave and close. Outstanding holds and host leases expire. |
| PLAYBOUND_NATIVE_PILOTS | JSON array of exact builds, player limits and consenting test account IDs. No registrations by default. Remove a build or account to invalidate that access. |

To stop all pilot work, set the read, write and offers flags to 0 and clear registrations. To restore the prior automatic matching policy intentionally, unset the offers variable. No destructive migration is necessary. The browser flag corrections, party redirects, availability privacy changes, feed identity fixes and legacy join validation are code changes independent of those flags.

The offer worker currently covers explicit game preferences and watches with a recent directory room, known capacity, reported population above the known bot count and free space. It skips active parties and fresh playing or launching presence. It uses one notification per account per UTC day. This pilot does not yet match two people into a private room, cover imported games or handle genre-only matching. Keep this switch isolated until those paths are qualified. Snapshot results are observations, so incomplete provider reporting can still affect availability.

## Directory

GET /api/v1/discovery/rooms accepts game, cursor and client=launcher. It reads existing MongoDB snapshots, caches raw inputs per instance for 30 seconds, then applies catalog and edition visibility before paging. Two missed five-minute intervals or a provider error remove a feed from current results. Missing sources are distinguished from fresh empty ones. A 409 means the snapshot changed and the caller should restart pagination. A card ID cannot be used for admission. No provider polling occurs on a room request.

GET, PUT and DELETE /api/v1/me/watches/{game} use the authenticated website or launcher account. DELETE /api/v1/me/watches/all clears title watches. Deletion is possible even when discovery is off. The current pilot limits watches to 20 games per account.

## First-party peer rooms

Register an isolated fixture like this with real test account IDs and the digest of the build under test.

```json
[{
  "build": {
    "game": "fixture", "edition": "official", "version": "1",
    "protocol": "1", "platform": "win32", "contentDigest": "fixture-only"
  },
  "maxPlayers": 4,
  "users": ["000000000000000000000001", "000000000000000000000002"]
}]
```

The trusted launcher calls POST /api/v1/auth/launch-grant with its current bearer and a JSON object containing build. Only modern, independently revocable launcher credentials work. Pass the one-time grant to that process privately. Never pass the launcher token to the game. The launcher must verify the installed binary before requesting this grant. That shipping integration is pending. A declared digest is not proof that a binary was measured.

Use the [client](../platform/src/lib/multiplayer/native/client.ts) with a trusted HTTPS origin. On connection failure keep offline play available. Grant exchange is valid for 60 seconds. Game access lasts 15 minutes and is checked against the parent credential, account, game entitlement and pilot list. Reauthorization needs a new launcher grant.

```ts
const game = await connectGame(origin, build, launchGrant)
const capabilities = await game.capabilities()
const { items } = await game.browse()
// After the player selects a room
const room = game.room(selectedRoomId)
const plan = await room.preview()
if (plan.action === "join") {
  const handoff = await room.join(plan.roomRevision, stableRequestId)
  // Confirm the same attempt when the client enters the lobby.
  await room.arrive(handoff.attemptId, plan.roomRevision, arrivalRequestId)
}
```

A host creates a public pilot room using game.create(title, capacity, requestId), then sends a heartbeat every 20 seconds. A missed 60-second lease closes access even before MongoDB cleanup. Guests hold capacity for 30 seconds. Reuse the same request ID for a transport retry. On a stale preview, preview again. The host cannot overwrite occupancy. The API derives message senders from membership and filters inboxes by recipient. A new collection owns pilot seats, so legacy room codes cannot alter them.

## Validation and next gates

- [Native route and concurrency tests](../platform/src/lib/multiplayer/native/rooms.test.ts) drive the SDK through the real route handlers using an isolated MongoDB process. The group contention test exercises internal seat allocation only. The public pilot admits one authenticated solo player at a time and refuses grouped admission.
- [Directory tests](../platform/src/lib/multiplayer/directory.test.ts) and [route tests](../platform/src/app/api/v1/discovery/rooms/route.test.ts) cover the 14 observed mismatches, private data, freshness, ordering, pagination and rollout gates.
- [Availability tests](../platform/src/lib/playTogether/availabilityMatching.integration.test.ts) cover notification deduplication, busy players and pausing the matcher.
- Before public use, complete verified launcher grant delivery, game-side account linking, privacy and block checks between native members, Party roster and entitlement admission, invite visibility, hosted allocation, queue integration, renewal, event replay and load testing. Verify indexes and measure database usage under staging traffic.
- Hyperdisc Arena needs a buildable client. Test two clean profiles on separate networks, including recovery, cancellation and negative cases. Run the private Wesnoth and OpenMoHAA pilots with permitted assets and consenting hosts before making native support claims. Keep the current upstream defaults and attribution. No GameSpy-compatible master is deployed by this change.
