# PlayBound rules

The one set of rules for this repository. Change rules here, not in a second
file. Paths are relative to the repository root, and npm commands for the
website run in `platform/`.

## Commits and tool names

Never name an AI tool or vendor as a commit's author, committer or co-author,
squash merges included. Keep those names out of code, comments and docs too,
apart from this file's own name and names that belong to game content.

## Per-game fixes belong in the catalog

For all future game fixes, use `launcherInstall.fixes` on the game or
`installConfig.playbound_installer.fixes` on its edition. See
`docs/launch-fixes.md` for supported operations and rollout requirements.

Do not add a game-slug conditional to the launcher when a catalog operation
can express the fix. If a new operation is needed, implement and test it as
a reusable capability, then select it in the game's catalog entry.

Preserve player settings. Test recipe changes and removals on existing
installs, edition overrides, and offline starts. A removed recipe must not
return from a bundled or cached catalog.

For catalog writes, follow "The database is the source of truth" below: use the admin editor or the
reviewed catalog-wave workflow, never overwrite curated games from seed data.
Promote capabilities only for games and platforms that actually support them.

## The database is the source of truth for game content

Default to **no extra edition**. Check the base game's Play, Buy and Install
destinations first. Add an edition only when the player gets a distinct
playable build or experience. Follow the edition check in
`platform/docs/new-game-checklist.md` for manual entries, imports and catalog waves.

As of 2026-08-15 the production catalog in MongoDB is authoritative. Every
published game's content is correct as it stands there. The seed files in
`platform/src/lib/data/` — `games.ts`, `editorial.ts`, `editions.ts` — are potentially
stale relative to it, because curation has happened through the admin CMS and
directly against the database.

**Never push seed over a game unless the user names that specific slug.**

`POST /api/admin/games/sync` takes an explicit `slugs` array and `$set`s a whole
payload for each one. Naming a slug replaces that game's title, tagline,
description, longDescription, media, systemRequirements, qualityBar, faq,
bestFor/notFor, communityLinks, `launcherInstall`, status and published flag
with whatever the seed says. There is no merge and no "keep the newer value" —
it is a deliberate overwrite, which is why bulk mode is refused.

The global scripts that did this have been deleted rather than documented as
dangerous: `seed-mods.ts`, `seed-editions.ts` (which also flipped parent games to
published), `seed-launcher-install.ts` and `fix-game-media.ts` all looped every
entry. `sync-single-game.ts` went the same way on 2026-09-22: it was scoped to
one slug, which made it look safe, but it `$set` the whole document from seed
and then ran `Edition.deleteMany` and `CatalogMod.deleteMany` for that game,
recreating both from seed with mods forced back to testing/unpublished.
Measured across ten games it would have rebuilt 16 editions, unpublished 6
mods and reverted 32 curated fields. Nothing referenced it.

Their replacements are scoped and insert-only —
`seed:missing-games`, `seed:missing-editions` and `seed:missing-mods`, each of
which refuses to run without explicit slugs. `seed-games.ts` remains, safe only
because it counts documents first and exits if any exist.

See `platform/docs/database-seeding.md` for the full contract and when each is
appropriate.

Editing `games.ts` or `editorial.ts` is fine and does nothing on its own.

**A build writes nothing to the database.** `npm run build` used to end with
`seed:deploy`; it no longer does. The catalog is fully curated, so the correct
number of rows for a build to create is zero, and a build that can write is a
build that can surprise you.

### The catalog wave is the only way to update a published game

Catalog corrections reach production through the one-use
**Apply catalog wave** GitHub Action (`insert:catalog-wave`). Only a push that
changes `platform/scripts/catalog-wave.pending.json` can apply a wave. Not via local env pulls. See
`platform/docs/database-seeding.md` → *How allowlisted catalog changes reach
production*.

**Do not write another script that updates a published game.** Review the
exact target, old values, and new values in `platform/scripts/catalog-wave.pending.json`.
The wave refuses missing rows, stale old values, publication-state fields,
and unscoped or local applies. After a successful apply, the Action commits
the empty pending file back to `main`. A failed apply leaves the reviewed
payload in place for diagnosis; never clear it before resolving the failure.

The per-slug admin routes under `/api/admin/games/[slug]` remain fine — that
is a human editing one game on purpose, through the CMS.

`seed:deploy` still exists and still works — it is a manual tool now. Run it by
hand when a named game genuinely needs its seed mods created:

```
npm run seed:deploy
npm run seed:missing-mods -- --games <slug> --dry-run
```

Do not put it back in `build`. The `VERCEL_ENV` guard inside each script stays
as a second line of defence if someone does.

### New editions go in through the admin panel

Create editions at `/admin/games/<slug>/editions/new` so they are database
rows. Do not add rows to `platform/src/lib/data/editions.ts`. Seed rows that have no
database copy are moved with **Save seed editions to database** on
`/admin/games/editions`, which only inserts missing rows.

### The Game integrator writes draft and testing games

The signed `/api/integrations/nucleas/games` endpoint lets the Nucleas Game
integrator (queued from Admin → Add Games) create a draft and fill an
allowlisted set of fields and the `integrations` block. It refuses every write
to a published game and never publishes: a finished run moves the game to
testing. Rules: `platform/src/lib/integrations/pipeline.ts`.

### What this does not restrict

Automated maintenance is expected to keep writing:

- `/api/cron/catalog-versions` — the daily-cycle probe, run in five-minute slices. It writes
  `launcherInstall.detectedVersion` and the three `versionCheck*` fields by
  dotted path, so curated content is untouched, and it auto-patches
  `url`/`fileName`/`versionLabel` for `direct*` recipes by design.
- `/api/games/[slug]/install/report` — install telemetry.
- The per-slug admin CMS routes under `/api/admin/games/[slug]` — that is a
  human editing one game on purpose.

## Adding a new game is a six-step job, not a catalog row

> [!IMPORTANT]
> **MANDATORY POLICY FOR EVERYONE ADDING GAMES:**
> Everyone must read and follow `platform/docs/new-game-checklist.md` **before** adding any game.
> **Games must ONLY be entered via a browser and the PlayBound Admin Panel (`/admin/games`).**
> Never add games as bare unverified code rows. Work through all six steps for every game added in the same session.

For dedicated-server hosting, also complete
`docs/dedicated-server-game-checklist.md` before adding, enabling, or materially
changing any game/edition. The all-game parity scope and remaining rollout gates
are in `docs/server-hosting-parity-plan.md`, including self-hosted party controls.

### Policy for adding new games

**MANDATORY POLICY:**
1. Before adding any game to PlayBound, you MUST read and follow `platform/docs/new-game-checklist.md`.
2. **Games must ONLY be entered via a browser and the PlayBound Admin Panel (`/admin/games`).**
3. Never insert bare unverified catalog rows into code files. Complete all checklist steps (Install recipe wired for all supported versions/architectures/platforms, accurate download/install sizeMB, Full 8-item Editorial package, Multiplayer adapters, Controller support, Total conversion editions, and Mods) in the same session.
4. **Field Correlation & Data Integrity (Checklist §7):** Always consult the Field Correlation Reference in `platform/docs/new-game-checklist.md`. Ensure each field is populated with curated values rather than leaving scraped site artifacts.
5. **No Duplicate Taglines or Stale Scraped Taxonomy:** Tagline must never duplicate Description. Downloadable desktop games must have `launchMethods: ["install"]`, `browserPlayable: false`, real OS platforms (`Windows`, `Linux`, `macOS`), and never `platforms: ["Web"]` or `browserPlayable: true`.
6. **Mandatory Measured Install Size:** `sizeMB` must represent the actual package archive / installed disk size in megabytes. It must never be left at 0 MB or empty.

## Dedicated hosting onboarding

Applies to dedicated-server games and editions: `platform/game-host/`, `platform/src/lib/gameHost/`, `platform/src/lib/serverControl/` and `platform/src/lib/dedicatedHosting/`, and the launcher's local server files.

Before adding, enabling, or materially changing dedicated hosting, read
`docs/dedicated-server-game-checklist.md` and `docs/server-hosting-parity-plan.md`.

Apply the checklist to community, customer-owned, party-dedicated and self-hosted
games, including editions and shared-installation aliases. Do not claim all-game
support because a feature works on one Steam game or one operating system.

Use existing recipes, ServerControlAdapter, typed settings, public Join flow,
party permissions, and the single Ctrl+P helper. Record verified controls and
explicit engine limitations. Never treat an unknown player count as empty.

Catalog edits still follow the catalog rules above and the browser/admin workflow.
Do not pull secrets, edit environment files, or overwrite unrelated database data.

## PlayBound Connect

Applies to party join, game-host, adapters, STUN/TURN and CLI connect syntax.

Read `docs/playbound-connect.md` before changing join, hosting, connect args, adapters, or transit.

- `HOSTABLE_GAMES` and `platform/game-host/recipes.js` must stay in sync.
- Launcher `connectArgs.js` is authoritative for hosted slugs (overrides the install record).
- `connectArgs: null` means in-game join (`manualConnect`), not "unsupported".
- Discord is voice/chat. Game traffic is outbound to the VPS (or STUN/TURN for P2P).
- Do not put `GAME_HOST_SECRET` or other secrets in docs or UI.

## Launcher release

Applies to building and shipping the launcher.

Follow `docs/launcher-build-and-upload.md` when present. Signing theory is `docs/windows-code-signing.md`. The user does not run a local Next server.

### Required sequence (Windows signed / public)

1. Bump `launcher/package.json` `"version"` (and lockfile top-level version).
2. Commit/push if they asked. `dist:prod` overwrites `launcher/catalog.js` from production catalog.
3. In `launcher/`: `npm run signing:status`, then `npm run dist:prod` (auto-picks The Media Shop cert when present).
4. **Admin → Download mirrors → Upload signed launcher** with `PlayBound-Setup-<ver>.exe`.
   Server route `/api/admin/launcher-release` archives to VPS and publishes `latest.yml`.
5. When the row shows **On VPS / verified**, **Promote to R2** in that same admin cache table.

That is the **entire** public signed Windows process. Do **not** run `upload:launcher -- --prod` for Windows — the script refuses it. Local CLI cannot VPS-archive (`MONGODB_URI` / `GAME_HOST_SECRET` are Vercel Sensitive).

#### `.exe` hard rule (electron-updater)

`latest.yml` file URLs **must** end with `PlayBound-Setup-<version>.exe` (e.g. `/api/launcher/download/PlayBound-Setup-0.3.56.exe`). electron-updater caches by URL basename; a bare `/api/launcher/download` saves as a file named `download` and Windows asks what to open it with. Guards live in `platform/src/lib/launcherUpdateFeed.ts`.

### Unsigned / other

- Unsigned: `dist:dev` + `upload:launcher` (admin channel only). Do not VPS-archive unsigned Windows as the public installer.
- Mac/Linux: `dist:mac` / `dist:linux`, then `upload:launcher -- --mac|--linux --promote-prod`.

### Do not

- Retry `dist:prod` after eSigner auth failures (burns quota).
- Use bash `&&` / `VAR=value` on PowerShell; use `;` and `$env:NAME`.
- Claim the release is ready for Promote to R2 before VPS `vpsStatus === "verified"`.
- Commit `.env.local` or certs.
- Publish a public update feed URL that does not end in `.exe`.

After Admin upload, remind: wait for verified VPS, then Promote to R2.

## Next.js in `platform/`

This Next.js version has breaking changes: APIs, conventions and file structure
may differ from what you know. Read the relevant guide in
`platform/node_modules/next/dist/docs/` before writing code, and heed
deprecation notices.

## Web Browsing & Research

- You have full permission to search the web, fetch URLs, read online documentation, and browse web pages autonomously whenever needed.
- Never pause or ask the user for permission to view webpages or perform online research.
