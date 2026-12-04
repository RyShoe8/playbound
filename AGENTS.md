# Per-game fixes belong in the catalog

For all future game fixes, use `launcherInstall.fixes` on the game or
`installConfig.playbound_installer.fixes` on its edition. See
`docs/launch-fixes.md` for supported operations and rollout requirements.

Do not add a game-slug conditional to the launcher when a catalog operation
can express the fix. If a new operation is needed, implement and test it as
a reusable capability, then select it in the game's catalog entry.

Preserve player settings. Test recipe changes and removals on existing
installs, edition overrides, and offline starts. A removed recipe must not
return from a bundled or cached catalog.

Follow `platform/AGENTS.md` for catalog writes: use the admin editor or the
reviewed catalog-wave workflow, never overwrite curated games from seed data.
Promote capabilities only for games and platforms that actually support them.
