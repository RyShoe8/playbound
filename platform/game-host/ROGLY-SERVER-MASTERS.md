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

For an isolated customer runtime, run `pb-provision-rogly-master <catalog-sha256> <playbound-isolated-name> --verify-only` to check the catalog. Omit the final option to register the on-demand mount on a new node. The original published path under `/usr/local/libexec` triggers a restore on first access. The restore checks each file against the approved registry, checks the compressed object, then publishes the complete tree with its original permissions. The idle cache sweep checks mount namespaces and process references before releasing local files.

For a Steam installation, run `pb-restore-rogly-steam <catalog-sha256> <installation> <new-staging-directory>` as the game-host account. This command requires a complete depot inventory, file modes and matching build manifests. Large objects are content-addressed and shared across builds. Small-file packs use ordered ranges of the same depot inventory. The restore checks Steam's per-file hashes before promoting the staged directory. Configure instance-specific settings and verify the existing game recipe on the destination node.

For reviewed legacy distributions and installer media, use `pb-restore-rogly-portable <catalog-sha256> <portable-name> <new-staging-directory>` as the game-host account. The catalog records exactly which files are in the distribution. Games installed from system packages also need the matching distribution and libraries. The packages section identifies archived exact-version game packages.

## Existing game-host nodes

Use `python3 -I tools/install-cs2-customer-assets.py --defaults-only` on a trusted operator node with the matching Steam configuration files to seed or verify the seven approved defaults without loading the full CS2 volume.

The hourly sweep can unmount a publication when less than 96 GiB is free and the mount and cache are at least an hour old. It checks signed object metadata, process references and mount namespaces, leaves the automount enabled and never forces an unmount. It verifies the local inventory before deletion. Ordinary game folders and Steam test installations outside the volume cache have separate lifecycles.

For CS2, deploy the split-volume reader on every receiving node before importing the new registry. The publisher's `--cs2-reuse-steam` mode requires the reviewed publication mounted under `/srv/verified-publications`. Keep referenced Steam objects for the full life of the registry. Restore copies matching local files or retrieves the individual objects from Rogly and checks every digest. Budget the entire unpacked inventory plus 16 GiB of local headroom. Supply the seven reviewed private configuration defaults separately. A registered volume alone does not enable rentals.

The authenticated agent serializes component eviction with room starts and updates. Use `POST /updates` with action `evict-cached-master` and the installation key for a registered executable or JAR. For Steam depot data, use `evict-depot-assets` with the installation key and an optional retained update's rollback ID. The agent verifies the file again before releasing it. The layout index also identifies exact duplicate upstream files in other installations using SHA-256 and the immutable runtime manifests. The agent can release these with `evict-layout-assets`. Ordinary starts and update workers restore evicted files. A partially completed restore retains its local marker for retry.

The component publishing service checks installed builds daily. The catalog service records completed archives. For immutable publications with a new manifest, archive the new tree, validate its receipt, and activate the new version. A successful inventory scan alone does not constitute a verified archive. Monitor the per-family receipts and service results. During an upstream outage, a warm installation can continue serving. A cold start requires a successful verified download.

All record counts describe files, packages or installations, according to their section. Several packages may belong to one game. Missing entitlements, incomplete depots, OS libraries and instance-specific secrets must be handled separately when provisioning a new node.
