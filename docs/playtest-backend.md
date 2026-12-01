# Playtest backend

`playtest` describes an unreleased game or demo that already has a playable
build. It is distinct from `testing`, which is an internal catalog QA state.

Playtests are ordinary `CatalogGame` records in the existing admin games list.
They use the same slug, editions, install recipes, controller configuration,
hardware requirements, editorial fields, media, reviews and multiplayer/party
configuration as other games. Capability claims still depend on each game's
actual configuration; the status does not invent controller or server support.
There is no parallel collection or game identity to migrate at release.

For this private preparation phase:

- Existing admin create, edit and status endpoints accept `playtest`.
- In **Admin → Games**, choose **Playtest** in a game's Status dropdown.
  The status filter can show only Playtest games. For a new or existing game,
  **Publishing → Playtest** in the editor saves the same status.
  Both controls use the shared status list. This does not launch the public section.
- `published` is synchronized to `false`. Assigning Playtest is not a public
  release and does not queue a new-game announcement or Discord provisioning.
- Playtest remains CMS-only, including when the normal catalog is loaded with
  `includeTesting`. No public section, navigation, launcher listing or sitemap
  entry is enabled. Explicit unpublished admin reads retain the full record.
- Public edition search and detail APIs also require a visible parent game, so
  attaching an otherwise public edition cannot expose a Playtest. Search applies
  this gate before its result limit.
- The scheduled install-version probe maintains enabled Playtest install
  recipes, using its existing field-scoped updates.
- Moving to Published later uses the ordinary publication workflow and keeps
  the game's identity and related records.

No existing games are reclassified and no database migration is necessary.
The future public Playtest launch must explicitly update visibility and product
surfaces; adding an enum value does not launch the section.

`platform/src/lib/catalogPlaytest.integration.test.ts` exercises the admin APIs,
schema, feature preservation, authorization and visibility against an isolated
MongoDB process. It never connects to the live database.
