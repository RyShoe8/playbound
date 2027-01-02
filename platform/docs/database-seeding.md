# Database seed scripts

The catalog in MongoDB is the source of truth. The files in `src/lib/data/` —
`games.ts`, `editions.ts`, `mods.ts` and friends — are **seed**, and they are
potentially stale against it, because curation happens through the admin CMS and
directly against the database.

That single fact decides how every script here behaves. Seed can *add* what the
database does not have. It must not *correct* what the database already has,
because seed is the older opinion.

Editing a seed file is always safe. Nothing reads it at runtime and nothing
seeds on its own. The risk is only ever at write time.

---

## How one-use catalog changes reach production

**Use the GitHub Action — do not apply from a local machine.**

Production Mongo credentials are not for local shells, `vercel env pull`, or
`vercel env run`. Targeted catalog writes go through
[`.github/workflows/apply-catalog-wave.yml`](../../.github/workflows/apply-catalog-wave.yml):

1. Begin with `scripts/catalog-wave.pending.json` empty. Add one named wave
   id and up to 50 exact game, edition, or mod operations. Every field needs
   both its reviewed current value (`expected`) and proposed value (`set`).
   Use `null` in `expected` for an absent field. Never include credentials.
2. Run `npm run insert:catalog-wave -- --check` locally to validate the file
   and every proposed field against its catalog schema without connecting to
   the database. Required values, nested validators and unknown fields are
   checked before an apply can write any record. Review the diff, then push the pending
   file to `main`. This is the only push path that starts the Action.
3. The Action checks all old values before its first write. It then updates
   only the named records and fields, with no upserts or deletes. If an Admin
   value has changed, the Action fails rather than overwriting it.
4. On success, the Action commits the empty pending file back to `main`.
   Verify that cleanup commit and the live record. If the Action fails,
   keep the pending file intact while investigating; reruns skip operations
   already applied and refuse later Admin changes.
5. Never `POST /api/admin/games/sync` to “fix” an existing SoC/CoP (or any
   curated) row from seed. Never `DELETE` catalog games.

### Reviewed insert-only wave

For an explicitly requested batch of new private records, use the same one-use
Action with top-level `"mode": "insert-only"`. Each operation has exactly
`kind`, `key`, `expected: null` and `insert`. The key supplies the game slug
or the edition’s `parent/child` pair. Each parent must be a game in the
same batch. A game must start as `draft` or `playtest`. Editions start
hidden, coming soon, unverified and non-default. The normal admin review
and playtesting steps still apply.

An edition can carry its whole page: branding, long description, FAQ, credits
and requirements. An edition of an owned game uses `locate-then-zip`, or
`locate-then-nsis` with `checksumMd5` when the mod only comes as an NSIS setup
program. A standalone edition uses `direct-zip`, `github-installer` from the
repository its page links to, or `direct-installer` for a community server's own
launcher setup, served from the website its page links to. See `extraOverlays`, `baseRootDirs` and `expectedPaths` in
`src/lib/editionTypes.ts` for patches and for games whose program sits in a
subfolder.

A `mod` operation (key: the mod slug) adds one draft mod to a game that is
already in the catalog. It needs a direct zip and its `archiveSha256`.

Run `npm run insert:catalog-wave -- --check` and
`npm test -- src/lib/catalogWaveAdditions.integration.test.ts` to check the
actual pending file against an isolated local replica set. The production
Action requires existing unique indexes and a transaction. It checks for
overlap, inserts only new documents, verifies their state and parent links,
and commits as one unit. A fully present batch can be retried after a
cleanup failure. Existing private games with matching slug, title, source
and status are preserved, including their admin edits. A new edition can
link to that matched parent. Conflicts and orphaned editions stop the batch.
This mode cannot mix inserts with field patches.

The wave contains no standing targets. Seed and editorial changes alone do
not trigger catalog writes. The script rejects arbitrary command-line scopes.
`npm run build` still writes nothing to the database — that stays intentional.

Local `seed:missing-* --dry-run` is fine for reading blast radius when a
usable URI is already in the environment. It is not the production apply path.

---

## The safe scripts

All three follow the same contract:

- **Scoped.** They require explicit slugs and refuse to run without them.
- **Insert-only.** An existing row is left exactly as it is — no `$set`, no
  merge, no "fill in the gaps".
- **Never delete.**
- **Idempotent.** The second run and every run after it is a no-op.
- **Draft.** New rows are created unpublished, so a person decides when they go
  live.
- **Never fail a build.** They exit 0 on error. A missing mod is recoverable; a
  deploy that will not ship is not.

```bash
npm run seed:missing-games     -- --slugs opentyrian
npm run seed:missing-editions  -- --games holocure
npm run seed:missing-mods      -- --games wolfenstein-enemy-territory
```

Add `--dry-run` to any of them to print what would be created without writing.
Do that first. It costs nothing and it is the only way to see the blast radius
before it happens.

### On build: nothing — on catalog wave: allowlisted writes only

**`npm run build` writes nothing to the database.** It is `next build`
followed by `check:auth-urls`, which only reads.

It used to end with `seed:deploy`. That was appropriate while the catalog was
still being filled in and a deploy creating an absent row was useful. The
catalog is curated now, so the right number of rows for a **build** to create
is zero — and a build that *can* write is a build that can surprise you on a
day you were only shipping a CSS change.

Allowlisted production writes use **Apply catalog wave** (see above), not
`build`.

`seed:deploy` is still defined and still works. It is a manual tool:

```
npm run seed:missing-mods -- --games <slug> --dry-run   # look first
npm run seed:deploy                                     # then write
```

**Do not put seeding back in `build`.** Catalog-wave applies stay in the
GitHub Action / `postdeploy:catalog` path.

The `VERCEL_ENV === "production"` guard inside each script stays regardless. It
is now a second line of defence rather than the only one, and it is worth
keeping because preview deploys carry production's environment variables — a
branch build would otherwise write to the live catalog.

And if you ever do reintroduce a build-time step, do not try to guard it in
package.json. The obvious shape —

```
node -e "if (notProduction) process.exit(0)" && npm run seed
```

— runs the seed on success, which is backwards, and the mistake is invisible
until a preview build writes to production. That is why the guard lives inside
the scripts.

---

## What was removed, and why

These existed and were deleted rather than fixed. Each looped the entire catalog,
which no amount of care at the call site makes safe.

| Script | What it did |
|---|---|
| `seed:mods` | `deleteMany` twice, then upserted every mod in the catalog |
| `seed:editions` | Looped every edition **and flipped parent games to published** |
| `seed:launcher-install` | Rewrote every game's install recipe from seed |
| `fix:game-media` | Rewrote media across every game |

`seed-editions.ts` is the clearest example of why a global script is the wrong
shape: adding an edition should never publish a game, but as one loop over
everything it did both, and the second effect is invisible from the name.

---

## Still present, and when they are appropriate

| Script | Safe because |
|---|---|
| `seed:games` | Counts documents first and exits if any exist. First-run only. |
| `seed:admin`, `seed:developers`, `seed:hardware`, `seed:collections`, `seed:weekly`, `seed:store-providers`, `seed:mod-classifications` | Reference data, not curated catalog content. |
| `insert:catalog-wave` | Reads one reviewed pending file, requires exact old values, and is cleared after a successful GitHub Action run. |
| `patch:named-mods` | Named mods only. |
| `fix:mod-media` | Backfill-only — fills empty fields, never overwrites. |
| `migrate:*` | One-off schema migrations. Most take `--apply`; without it they report and change nothing. |

---

## Writing a new one

Before adding a script that writes catalog content, check whether an admin route
already does it for one record. `POST /api/admin/editions/materialize` and the
per-slug routes under `/api/admin/games/[slug]` exist precisely so a human can
change one thing on purpose.

If a script is genuinely needed, copy `seed-missing-mods.ts`. It is the shortest
correct example of the contract above.

Two specific traps, both of which have already happened here:

**`findOneAndUpdate` with `upsert: true` is not an insert.** It rewrites a row
that appeared between your read and your write. Use `create` and treat a
duplicate-key error as the success case — it means someone else got there first,
which is exactly when you should decline.

**"Only fills empty fields" is still a write to every row.** It touches
`updatedAt` on the whole collection, and it encodes an assumption that an empty
field means nobody has decided yet, when it may mean somebody cleared it.

---

## Related

- `CLAUDE.md` (repository root) — the source-of-truth rule and what automated maintenance is
  still expected to write (`/api/cron/catalog-versions`, install telemetry, the
  per-slug admin routes).
