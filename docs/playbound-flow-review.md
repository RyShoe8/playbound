# PlayBound flow review

> This is the original review. The [implementation report](./playbound-flow-implementation.md) supersedes the approval proposal below. [Compare the implemented paths](./playbound-flow-map.html#implemented).

**Recommendation — start with Play Together, event creation and Library.** Keep the five desktop destinations. Let people finish the task where they started it, then offer a full page when they need more detail. Start with the scheduling gap before moving navigation.

[Open the interactive flow map](./playbound-flow-map.html) · [Explore Friends](./playbound-flow-map.html#node/%2Ffriends) · [Inspect the complete inventory](./playbound-flow-map.html#index)

## Decisions to review

| Decision | Recommended direction | What stays available |
| --- | --- | --- |
| Where should I find my next game? | **Play Together → Scheduled** lists upcoming parties. **Find a time** is a scheduling action. **Events** keeps public tournaments and campaigns. | Event links, RSVPs, reminders, party invites, matches, brackets and recaps |
| Where does my party live? | Keep the party running in one place. Show an active-party shortcut and reuse the same party controls on game pages, Library, Friends and Play Together. | Roster, requests, privacy, voice, chat, leader controls, game selection and reconnect |
| How much detail belongs on a game? | Keep Play or Install foremost. Put secondary reference content in a compact menu, preserving conditional actions and direct URLs. | Editions, mods, controls, fixes, requirements, saves, guides, achievements, news, reviews and discussions |
| Should we remove major destinations? | **Keep Home, Games, Library, Play Together and Events** through the first release. Preserve the phone rail and compact launcher. | Direct Friends access on phones, shortcuts, controller navigation and public discovery pages |

## What the map shows

The review covers the redesigned web and release-launcher flow at `bf22dda1`. It is a source review with targeted automated checks. No production traffic, customer accounts, purchases, physical controllers or live game sessions were used. The examples below describe reachable paths. Their frequency is unknown.

| Inventory | Web | Launcher |
| --- | --- | --- |
| Route or view definitions | 174 page files, including 68 admin and 6 developer-dashboard files | 22 dispatched views plus the Servers alias |
| Other places people interact | 21 dialog families, 18 panels, 2 menus and a Friends window | 23 dialog families, 21 panels, 3 menus and 8 windows |
| Small-screen navigation | Home, Games, Friends, Library and Profile or Sign in | Compact Friend View offers Friends, Play Together and Library |

Eight web page files always redirect. There are also 17 additional page aliases in Next configuration. The resulting **166 rendering page templates** include authenticated work areas, alternate URLs for the same component and landing pages. None of those counts measures how many screens a person visits. The map includes **470 items and 1,226 directed connections**, including 430 conditional source references. Repeated controls and confirmations are grouped by task. A route template represents all of its game, user or server IDs.

1. **Scheduled can be empty even when a future party exists.** Web requests up to 40 public party events. The Scheduled component renders only live or starting within 15 minutes and drops its All Events link when empty. The redesigned Events index lists tournaments and campaigns. In the launcher, Scheduled switches into Events with a party filter. Someone looking for tomorrow's game gets different answers. Do not infer that a private RSVP is visible in a public feed.
2. **Friends also hosts the party.** The web route handles roster, availability, requests and privacy plus active-party and creation states. A signed-in invitation redirects there. In the launcher, the Friends renderer stays alive for party and invite handlers. The Play Together bar exposes both Friends and Availability, and adds a second link to Multi Pass. A redesign must keep the retained session independent of the tab in front.
3. **Some of the apparent duplication already shares code.** Web Devices and Profile → Devices mount the same component. The launcher Devices view is internally named `couch`. The launcher embeds the web Multi Pass flow. Hosting uses matching planner implementations and already retains plan state. Preserve these patterns. Consolidating menu labels alone saves no steps.
4. **Several controls change context unexpectedly.** Launcher Connected accounts under Add games changes the shelf to Owned, while scanning from Owned changes it to Installed. Selecting a library cover expands local management on both clients. Game overview then opens a second catalog surface. The launcher refreshes the event list after creation, while web normally opens the new event.
5. **Game detail is a high-impact place to test changes.** The map records 21 outgoing web actions or section changes and 18 on launcher game detail, excluding component references. Those branches depend on the title and device. The web already groups overflow under More. Both clients already bypass some unnecessary choices, including the launcher edition picker when an edition is known.

## Proposed navigation

| Destination | Web and launcher behavior | Boundaries to keep |
| --- | --- | --- |
| Home | Resume a game, return to an active party, see the next confirmed plan. Use the same underlying actions as Library and Play Together. | Keep recommendations and guest onboarding. No extra dashboard. |
| Games | One results area with Games, Editions, Mods and Deals as switchable scopes. Treat typed search as a query on those results. | Keep shareable filters, studio and collection results, gear and every public detail URL. Preserve launcher shortcuts and friend and event search. |
| Library | Installed, Owned and Favorites stay visible. Saved, collections, device, store and status are filters. Selecting a cover keeps the results list and opens one contextual panel on wide screens. | Retain full-screen detail for phones, controllers and deep links. Preserve private imports, custom games and offline use. |
| Play Together | Open parties, Public servers, Friends and Scheduled. Include Rooms when enabled. Show the active party above the current list. Put Availability under Find a time, reachable directly. | Private party state, public discovery, invites and public servers keep separate eligibility rules. |
| Events | Tournaments and campaigns. Use one contextual creator with advanced setup available. Successful creation opens the event on both clients. | Preserve full-page creation, validation, team sizes, hosting options, organizer permissions and Riot linking. |
| Workspace and account | Devices, My Servers, Multi Pass and role tools retain shortcuts. Link to one canonical Devices surface. Use explicit labels for store imports, social connections and local PC settings. | Keep feedback, inbox, security, account deletion, billing and sign-out accessible. Account settings must remain available to guests where applicable. |

**Phone and controller exception.** Keep Friends on the phone rail and show a direct route from it to the party and upcoming plans. Preserve the current menu path to Events and Play Together. A narrow screen can replace the list with the detail and restore the selection on Back. Avoid stacking drawers. Keep full-window, compact, pop-out and in-game controls usable without a mouse.

## Where a screen can be saved

Count a full-page or launcher-view change after the stated starting point as one transition. A filter change, focus panel or dialog is tracked separately. Each target applies to one example path. Measured averages would require usage data.

| Starting task | Current path | Proposed path | Target |
| --- | --- | --- | --- |
| Web host starts on Events and publishes with default options | Events → Create event → Event detail | Events → inline composer → Event detail | **2 → 1** page changes. Keep the full editor for complex events. |
| Web player on a game starts a party and stays on that game | Game → Friends with game selected → party form → active party | Game → shared inline party controls → active party in place | **1 → 0** page changes. Keep visibility and invite review. |
| Launcher host starts on Play Together and creates a party | Drawer → Friends with active party | Drawer → active party in the same view | **1 → 0** view changes. Reuse the existing party session. |
| Launcher player on Play Together checks Scheduled | Play Together → Events filtered to party | Play Together → Scheduled section | **1 → 0** view changes. Keep direct links from Events. |
| Launcher player on Installed connects a store through Add games | Add games → Owned → Connected accounts → store sign-in | Add games → Connected accounts in place → store sign-in | **1 → 0** forced shelf changes. No change to authentication. |
| Ready installed game opened from the web | Protocol → launcher action view → launch progress | Protocol → launch progress over current context | **1 → 0** dedicated action views on the ready path. No promised click saving because it can already auto-start. |

**Protect the fast paths.** An eligible card can already play directly. An ordinary install link already opens game or edition detail. The launcher already has a direct party action for supported games. Never add a review step to those paths for visual consistency. Keep a full recovery surface for missing games, join information, add-ons, access problems, save conflicts and retry or cancel.

## Delivery plan

### 1. Fix scheduling and event completion first

- Give web Scheduled a real upcoming list and explicit empty, loading and retry states. Separate the signed-in player's invitations and RSVPs from discoverable parties. Reuse existing access checks, support pagination, display local time and show live or imminent parties first. Link to Find a time and public events even when the list is empty.
- Keep the launcher's party filter available from its old target. Render the list inside Play Together. On event submission, open the returned event ID on both clients. If an ID is unavailable, keep the success message and a highlighted refresh result. Never resubmit to obtain an ID.
- **Acceptance** — test a party tomorrow, one at the 15-minute threshold, a live one, a cancelled one, no parties, a private invite, a time-zone change and an unauthorized guest. Back returns to the correct filter. Add an inline simple web composer only after the creation and recovery tests pass.

### 2. Keep party actions in context

- Use the existing party store and a single mounted session per client. Open the same creation controls from the game, a Library item, Home or Play Together. Carry game, edition, selected friends and visibility. If already in a party, offer Return to party or a deliberate switch.
- Collapse duplicate launcher navigation to one Find a time action and keep Multi Pass in the workspace plus contextual capacity help. Keep the Friends roster, requests and privacy directly reachable. Make Looking to Party a visible opt-in with an expiry and clear audience.
- **Acceptance** — accept an invite from Inbox, a public link, Discord and a notification while browsing. Return after installing the right edition. Verify leader transfer, host install, world and server selection, joining, chat, voice continuity, leave and reconnect. Keep Free and Multi Pass limits, optional Nucleas media, Discord fallback and microphone or screen consent intact.

### 3. Shorten Library, catalog and launch paths

- Open store connection and scans over the current shelf. Restore selection, scroll and filters on close, denial or cancellation. Offer View imported games on success. Keep manual executable selection, scoped folder access, import review and the sharing opt-in.
- Put the existing local actions and catalog summary in one selected-game panel. Keep full detail for reading, sharing and community work. Use one edition selection value across detail, install and retry. Reuse existing install capability rules. Keep Play Online, controls and access requirements visible when relevant.
- Pilot the compact progress treatment only for a validated ready play or join. Retain action deduplication, manual join instructions, cancellation, queue visibility and the originating party. Review search consolidation separately after comparing completion from suggestions and all results.
- **Acceptance** — test offline starts, existing and missing installs, imported and orphaned games, saved games, multiple editions, paid titles, unsupported devices, browser games, external stores, mods and uninstall confirmation. A repeated protocol event launches or downloads at most once. Never change the catalog or player settings as part of navigation work.

### 4. Unify secondary destinations after the core flows hold

- Use `/devices` as the standalone target. Keep `/profile?section=devices` as a compatible entry. Distinguish device pairing and streaming from update preferences and local storage. Keep Send to PC and Play Remotely distinct. The former needs acceptance on the receiving machine and opens a page. The latter starts a stream. Keep the controller URLs, QR codes, manual entry and mapping screens.
- Keep the hosting planner's three meaningful choices. From My Servers, show active instances before upsells and open a selected instance directly. Retain the practice panel, licensing, checkout return, account recovery, unsaved file warnings, permission checks, web Lobby and launcher Network.
- Keep public developer pages separate from authenticated editors. Reuse one editor frame across admin game tabs only if it preserves draft state, role checks and every existing URL. Preserve submission review, security and audit records. No admin route removals in this plan.

## Release checks

Measure each change separately against the existing flow. First record anonymous task starts, successful completions, backtracks, view changes, time to playable state and failure categories by surface. Avoid names, invitation codes, URLs with tokens, file paths, chats or media. Establish current rates before setting a conversion target.

| Gate | Evidence required before expanding |
| --- | --- |
| Task success | Compare invite-to-join, installed-game launch, first install, event publication and import completion by platform. Confirm the targeted transition disappeared on the eligible branch. |
| State and safety | Zero new unauthorized disclosures, duplicated launches, lost drafts, unrequested imports, dropped active calls or lost selections in the regression suite. Pause on a confirmed regression. |
| Access and recovery | Verify signed-out returns, expired links, role denial, browser Back, launcher Back, Escape, keyboard focus, controller navigation, mobile rotation, offline mode and network retry. |
| Rollback | Release each change behind an independent switch. Keep old URLs, protocol actions, IDs, saved preferences and renderer state compatible. Roll back the specific change if completion or reliability worsens. |

**Suggested approval scope** — approve phase 1 for implementation and phase 2 for a prototype. Hold phases 3 and 4 until task testing shows that players can still find the removed entry points. No product behavior, deployment or catalog data changed in this review.

## Evidence and limits

The map groups repeated row controls, browser confirmations and transient progress variations. Shared navigation is drawn once. The node explorer separates modeled actions from static link references found in page and imported component source. A reference may describe another mode, a conditional branch, a protected role or a fallback. Pages without a verified incoming action remain searchable as entry points. Do not treat that as proof they are unused. Public aliases, guides and search landings must keep resolving.

- **Definitions** — `platform/src/app/**/page.tsx`, `platform/next.config.ts`, `platform/src/lib/preview.ts`, `launcher/electron-builder.js`, `launcher/renderer/boot.js`, `launcher/main.js`.
- **Navigation** — `platform/src/components/shell/{previewLinks.ts,MobileNav.tsx,WorkspaceSections.tsx,AdminNav.tsx}`, `platform/src/components/new/NewSiteShell.tsx`, `launcher/renderer/{siteShell,preview,playNavigation}.js`.
- **Scheduled and events** — `platform/src/app/multiplayer/page.tsx`, `platform/src/components/{MultiplayerHome,MultiplayerEvents,new/NewEventsSchedule,events/NewEventForm}.tsx`, `launcher/renderer/views/events.js` around the schedule filter and create handler.
- **Party and launch** — `platform/src/components/friends/{FriendsView,PartyView}.tsx`, `platform/src/components/GameCard.tsx`, `launcher/renderer/gamePartyAction.js`, `launcher/renderer/views/{friends,multiplayer,detail,deep-link}.js`.
- **Library and hosting** — `platform/src/components/{LibraryGrid,OwnedStoreLibraryPanel,hosting/HostingFlow,hosting/ServerControl}.tsx`, `launcher/renderer/views/{library,workspace,serverManager}.js`. The map lists the source for each item.
- **Targeted tests** — 41 web tests passed across navigation, game detail, compatibility and event listing. 22 launcher tests passed across tab order, party launches, membership, install choices, navigation, sign-in and release flags. A separate rendering check confirmed that the Scheduled list and its All Events link appeared at 15 minutes and disappeared at 16 minutes and 24 hours. It also covered live, cancelled and expired parties. A live end-to-end walkthrough and usage analytics remain necessary before deleting any entry point.
