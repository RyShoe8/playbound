# BOMBANANA follow-up C

Ready for the authorized source-reviewed community rollout: **Windows Steam customization progress only**. The guarded operation replaces the prior `{saves:false}` policy and touches only `launcherInstall.fixes`. A stale guard must be reconciled by the parent; this work does not apply it.

The [pinned community serializer](https://github.com/Arad119/BOMBANANA-Editor/tree/6d0288e0b805e6d92fd4ef270f10dbcd032ca9bd) identifies `bn_customization.sav` under Steam `userdata/<account>/4656000/remote`. Its README and Python implementation establish currency, cosmetic unlocks and loadouts, with a SteamId-bound signature. It was tested by its author against game 1.1.1 only. This is independent reverse-engineering evidence, not official source or our gameplay test. The public Steam app configuration corroborates app/platform/cloud support but supplies no AutoCloud filenames.

Use the existing Steam account selector, not the source editor's all-account enumeration. Copy the one opaque file unchanged; never run the editor, modify currency, re-sign, or transfer between accounts. The launcher binds the selected account and scopes snapshots by owner and edition. Other remote files, settings and credentials are excluded. No runtime changes or new selectors are needed.

**Limits:** campaign/level progress is not established and is explicitly excluded in the profile notice. Native macOS remains disabled because the supported account binding is Windows-only and the macOS payload/root is unverified. Linux has no supported install route. Author-confirmed 1.1.1 provenance does not imply a current-build gameplay test.

Static package discovery checked Steam library metadata and package names only: neither known Steam library contained appmanifest 4656000 or the game package, and D:/Games and D:/GOG contained no matching package. No user saves were inspected. The developer's Launch Features announcement describes modes but provides no campaign serializer/root. A game package or serializer trace is needed to extend beyond customization; a generic LocalLow guess is unsafe.

Validation uses the actual wave with real SaveData/saveOperations, fake Steam account metadata, and opaque BNC1-shaped fixture bytes. It verifies exact-file backup/restore, other-file preservation, separate owner namespaces, switch rejection, and unsupported platforms. Synthetic bytes are not asserted to have a game-valid HMAC. **Source review and synthetic tests only; not gameplay tested.** Detailed provenance is in the sibling research JSON.
