# Luanti G3 final gated rollout

Six guarded operations: base plus VoxeLibre, Mineclonia, NodeCore, Exile and Asuna. Unrelated fixes/install fields are preserved. All six strict schemas pass; all notices are <=300 characters; expected public guards matched at the saved receipt timestamp.

Scope is the digest-verified Luanti5.18.1 Windows portable executable, closed SQLite worlds and reviewed v7 metadata with installed dependencies. Actual --gameid selects the edition's worlds for snapshots, safety history, upload and restore; foreign-game archive worlds reject before live mutation. Base with no gameid intentionally covers all eligible worlds. No additional catalog/schema field is needed.

**41/41 targeted tests pass**, including actual CloudSaves/local IPC two-game transport, four cross-edition regressions, all five H safety tests and old-launcher refusal. Earlier generic-filter routing failure is resolved. Optional DB absence, fresh-world restore, auth-DB exclusion and connection-metadata projection and transaction rollback remain covered. World mod storage is included and may contain mod-owned secrets; matching games/mods are required. Dependency validation proves installed closure, not review or sanitization of arbitrary mod-owned SQLite values. No gameplay testing claimed.

See `docs/luanti-world-saves-contract.md` for exact API, scope, executable/source receipts and command. No DB apply or release here; final broader integration/release checks and physical acceptance remain. Source frozen.

Edition guards now use only installConfig.playbound_installer.fixes (previous fixes or null); base game retains launcherInstall.fixes. Unrelated config equality and unchanged recipe hashes were asserted before narrowing. Public derived versionLabel is neither guarded nor written. No release/pending assembly performed.
