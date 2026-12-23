# Friends redesign proposal

Friends should help a player decide who to play with and take the next step. Keep public discovery in Play together, the full event catalog in Events, and one active party across all three surfaces.

## Start with the player's situation

| First available situation | Lead action | What the player sees |
| --- | --- | --- |
| Already in a party | Return to party | Selected game and edition, ready count, any blocked launch, current call |
| Valid invitation | Review invite | Inviter, game, privacy and remaining time. Keep the invite in Inbox until answered. |
| Friend in an accessible party | Join party | Friends present, exact edition, mode, map and human seats. Recheck access and capacity on click. |
| Friends explicitly free now | Choose a game | Expiry, compatible shared games and any download or edition requirement |
| No immediate match | Plan a party | Earliest overlapping window in local time, who can make it and a game preference |
| No overlap or no friends | Share availability or Add friends | A single useful starting action. Keep incoming requests visible. |

Show one lead action. Keep the rest in the roster or schedule. Never treat being online as permission to invite. A current game by itself doesn't establish a joinable room. Show manual instructions for a supported manual join, and a game link when join is unavailable. A full room offers a later plan. A failed refresh leaves the last roster visible with a retry and rechecks stale actions.

## Layout and interactions

- **Friends** opens to a compact searchable roster under the lead action. Group by availability, activity, then offline. Show each person once with an avatar, name, explicit status, one line of context and one action. Open the profile for shared stats, achievements, games and message options. Put unfriend and block behind a confirmation. Keep Add friends and request counts at the top.
- **Select people** to reveal a persistent action bar. Intersect the selected friends’ shared games with the viewer’s eligible multiplayer catalog. Check edition, platform, capacity and install readiness separately. Explain which check is missing. Prefer what everyone can play now. Preserve the selection when opening a game or changing tabs. Review recipients, exact build and timing before sending a single invitation per person.
- **Find a time** uses shared availability, including expiry and timezone changes. Show a few overlaps and upcoming commitments, including a campaign chapter or a tournament check-in when the viewer is eligible. Open the original event for RSVP and readiness. Never create a second scheduled party for an existing event.
- **Requests and privacy** keep incoming and sent requests separate. Keep appear offline, activity sharing, play invites and notifications accessible. Apply server-side masking before ranking, including shared titles and party counts. A private profile stays private. Respect blocks and expired invitations on every action.
- **Web and launcher** use the existing shell, game art, section buttons, status colors with text labels and Inbox. On desktop keep the next session beside the roster. On phones put it below the first actionable row and use a bottom sheet for people and game selection. Use 44 px controls. Show a confirmed PC handoff for desktop games. In Electron reuse the current installation checks. Friend View and the overlay get the compact roster and current party without a second voice session.

## Availability, requests and search

**Find a time** keeps Set availability above the list of friends’ windows. The editor opens with editable day, start and end fields, a weekly repeat option and the local time zone. Show a friends-only audience next to the save action. Editing or removing a window immediately recalculates overlaps. Keep the original times visible for friends who do not overlap. A saved window is never an invitation. Reuse `PlayAvailabilityPanel` and `/api/friends/availability`. The current service accepts one temporary window and up to 14 weekly entries. Offer an explicit edit or replacement before overwriting an existing temporary window. Preserve the existing public visibility preference.

**Requests** separates incoming requests from sent ones. Count only incoming requests on the tab. Each card has a profile picture, username, request age, total hours played, the playtime percentile for a named shared game and the shared game titles. Use the existing playtime rank convention, such as “Top 4% in OpenRA”. Provide an avatar fallback. Only include statistics explicitly visible to the viewer. Hide missing or private data. The production profile permissions must be checked before returning stats to a pending contact. Accept adds the player to the roster and updates the badge. Decline removes the incoming card. Cancel withdraws a sent request. A profile opened from search returns to the same query.

**Add friends** focuses a username field when opened. Show sample suggestions in the concept. For production, use the current username endpoint, which accepts queries from three characters. Indicate the minimum while typing, trim a leading @, debounce requests, cancel stale reads and rank exact usernames above prefixes and partial matches. Keep blocked players and the viewer out of results. Handle existing friends, sent requests and incoming requests in place. A new request requires an explicit button press. Disable it while pending and show a retry if the server rejects it. Keep the existing player discovery and email invite options separately accessible.

## Delivery and checks

1. Share the ranking and selection rules with fixtures. Use the existing friends, availability and upcoming events reads. Reuse the Home matching logic in `HomePlayTogether.tsx` and `launcher/renderer/playMatch.js`. Audit edition matching and privacy first. Keep missing availability distinct from a confirmed conflict.
2. Update `platform/src/components/friends/FriendsView.tsx` and `launcher/renderer/views/friends.js` together. Reuse `PartyView`, `CreatePartyPanel`, `PlayAvailabilityPanel` and the launcher party store. Keep existing deep links, including party invites, the selected game and edition, and `?section=schedule`. Preserve roster selection and scroll through background refresh. Keep the signed-out invitation path.
3. Check an empty account, a busy evening, a quiet evening, an unavailable store, an edition mismatch, a friend going private and a last seat taken while joining. Verify Back, keyboard and controller navigation, narrow phones at 320 and 390 px, desktop, Friend View and two real clients. Confirm one launch, one invitation per recipient and uninterrupted voice through navigation. Compare time to first roster action and time to a joined party with the current build.

The interactive concept uses fictional people and local actions. It saves sample requests and availability in browser storage when available. Reset sample data restores the original examples. Account changes, messaging, real joins and invitations remain outside the prototype.
