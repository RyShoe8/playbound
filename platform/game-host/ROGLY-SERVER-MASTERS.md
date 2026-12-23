# Private Rogly server masters

PlayBound stores verified master files under the private S3 prefix `artifacts/server-masters/v1/`. The game-host agent obtains short-lived GET and multipart URLs through the internal archive-transfer endpoint. A master has no public artifact record. The servers still run on game-host nodes. Party placement, room saves, host identities, private game tokens and customer configuration are independent of the master cache.

## Restoring a node

Install the game-host agent and its normal OS dependencies, then run `tools/install-rogly-master-cache.sh` as root. Use `--publisher` on the source node. The installed helper names are:

- `rogly-master-volume.py` → `pb-rogly-master-volume`
- `rogly-master-cache.py` → `pb-rogly-master-cache`
- `provision-rogly-master.py` → `pb-provision-rogly-master`
- `restore-rogly-steam.py` → `pb-restore-rogly-steam`
- `restore-rogly-portable.py` → `pb-restore-rogly-portable`

Use the SHA-256 of a catalog published by the source node. Its catalog service records the digest after rereading its S3 object. Supply the destination host's normal signing environment through its service environment file. Each node needs outbound HTTPS to PlayBound and Rogly, GNU tar, zstd, curl, systemd and Python 3.11 or later.

Register the digest on the receiving node with `pb-register-rogly-catalog <catalog-sha256> --isolated`. This registers verified masters for ordinary provisioning and sets up lazy mounts for missing isolated publications. A request for a registered, absent game downloads and verifies its distribution under the game-host account. An existing installation keeps its own files.

For an isolated customer runtime, run `pb-provision-rogly-master <catalog-sha256> <playbound-isolated-name> --verify-only` to check the catalog. Omit the final option to register the on-demand mount on a new node. A server start that opens the published path under `/usr/local/libexec` triggers a restore on first access. The restore checks each file against the approved registry, checks the compressed object, then publishes the complete tree with its original permissions. The cache sweep checks mount namespaces and process references before releasing local files.

For a Steam installation, run `pb-restore-rogly-steam <catalog-sha256> <installation> <new-staging-directory>` as the game-host account. This command requires a complete depot inventory, file modes and matching build manifests. Large objects are content-addressed and shared across builds. Small-file packs use ordered ranges of the same depot inventory. The restore checks Steam's per-file hashes before promoting the staged directory. Configure instance-specific settings and verify the existing game recipe on the destination node.

For reviewed legacy distributions and installer media, use `pb-restore-rogly-portable <catalog-sha256> <portable-name> <new-staging-directory>` as the game-host account. The catalog records exactly which files are in the distribution. Games installed from system packages also need the matching distribution and libraries. The packages section identifies archived exact-version game packages.

## What stays on the disk

Files stay local until the disk is more than 75% full. `playbound-master-cache-sweep` then releases games until it is back at 70%. It runs every minute, does nothing below 75%, and picks in this order:

1. Games with no recent demand, least recently used first.
2. Popular games: three or more server starts in the last 14 days.
3. Games that subscribers run or recently ran.

A volume that has been open for an hour with nothing using it is closed first, then released. Files are kept when the archive cannot confirm its copy. The sweep never releases a game that is running, starting, or held for a party, a scheduled party, a tournament or a campaign. The agent records demand in `cache-demand.json` in its state directory and reports the ranking at `GET /cache`. A restore that does not fit asks the sweep for space first, then starts.

The website sends the schedule to `PUT /cache/schedule` every ten minutes: held games with an end time, and subscriber games. The agent restores held games in the background, one at a time. The list replaces the previous one, so cancelling an event removes its hold. `POST /cache/preload` restores one game when a party picks it. An edition uses the installation of its game. For OpenRA that includes every hosted variant.

## Inspecting a node without downloading games

Opening a path under `/usr/local/libexec/playbound-isolated-*` can download that whole game. Use these commands instead:

- `pb-rogly-master-cache status` lists what is local and what is archived. It never opens an on-demand path.
- `pb-rogly-master-cache warm <name>` downloads one volume on purpose. Installers and checks that read a published volume from a login session need this first.

A plain `ls`, `find` or `du` from an SSH session is refused with an error, and the reason is in `journalctl -u 'pb-master-*'`. Services, including game servers and the archive jobs, still restore on demand. The admin status, update list and "test all" pages read markers only. Testing one game or queueing its update still restores it, because both need the files.

## Existing game-host nodes

The authenticated agent serializes component eviction with room starts and updates. Use `POST /updates` with action `evict-cached-master` and the installation key for a registered executable or JAR. For Steam depot data, use `evict-depot-assets` with the installation key and an optional retained update's rollback ID. The agent verifies the file again before releasing it. The layout index also identifies exact duplicate upstream files in other installations using SHA-256 and the immutable runtime manifests. The agent can release these with `evict-layout-assets`. Ordinary starts and update workers restore evicted files. A partially completed restore retains its local marker for retry.

The component publishing service checks installed builds daily. The catalog service records completed archives. For immutable publications with a new manifest, archive the new tree, validate its receipt, and activate the new version. A successful inventory scan alone does not constitute a verified archive. Monitor the per-family receipts and service results. During an upstream outage, a warm installation can continue serving. A cold start requires a successful verified download.

If one isolated game fails the daily archive, the job still archives the others and then exits with an error. The journal names the game. "Mutable or untrusted publication" means something in its folder, or the folder itself, is writable or not owned by root. After fixing it, archive just that game by running `archiveIsolatedInstallations.mjs --only=<playbound-isolated-name>` with the same user and environment as the daily job.

All record counts describe files, packages or installations, according to their section. Several packages may belong to one game. Missing entitlements, incomplete depots, OS libraries and instance-specific secrets must be handled separately when provisioning a new node.

### Private world packages

Both registration and restore check the Steam tool ID, required engine path, matching builds, file limits and exact pack coverage for the nine world packages in `tools/steam-room-package.py`. A valid inventory alone does not enable rentals.

For Valheim, restore as the game-host account into a new directory using the approved catalog hash and add `--room-profile /absolute/new-profile.json` outside the destination. Compare the resulting SHA-256 to the reviewed release pin. Build 27032955 contains 991 depot files. Generated Steam manifests and room secrets must stay outside the publication.

As root, run `pb-publish-steam-room valheim /absolute/restored-valheim /absolute/new-profile.json`. The publisher requires a matching reviewed pin, rehashes the copied tree and refuses existing destinations. Keep existing rooms on their current installation during upgrades. Deploy the matching runtime, agent, network policy and website together before enrolling the node. The private recipe requires a ten-slot allocation, a sealed world password and the pinned read-only installation. The staging override is for isolated staging nodes only.

No other world package is approved for this publisher yet. Review executable dependencies and private writable directories per engine before adding a pin.

## Games too large for a second copy

A target with `archivedRollback` in `installationTargets.js` (Counter-Strike 2) is updated in place. The worker first saves a recovery copy that holds every file except the large ones already in the archive, plus the usual depot marker naming them. SteamCMD then updates the original directory under its staging name. If anything fails before activation, the recovery copy goes back into place, and unchanged large files are moved rather than downloaded.

The update needs a receipt for the installed build, so it can only follow a completed daily archive refresh. To roll back, the agent releases the current build's large files and then fetches the earlier ones.

### Install progress

While `pb-rogly-master-volume` restores an on-demand folder it writes the bytes unpacked so far to `/var/cache/playbound-master-volumes/.progress/<name>.json`, and removes the file when it ends. The agent combines that with its own downloads and reports `install` (phase, bytes and an approximate ready time) for pending servers in `GET /managed` and `GET /rooms`. These are display estimates only. The agent opens a customer server's on-demand folders before the start timer begins, so a long download does not count against the game's startup limit.

An installation in `games/` can be only a link to the game's published folder. The agent reads the link itself (`volumeLinks.js`), never a path through it, so status checks cannot start a download. Such games are updated by publishing a new package, not from the update list.
