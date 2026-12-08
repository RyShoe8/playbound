# F6: final edition save ownership review

All three opt-outs are now source-reviewed. **No safe client recipe is activated.** The wave intentionally has zero operations because the editions already contain `saves:false`. Exact current installConfig guards are recorded in the research JSON; do not submit no-op writes. This closes source-review gaps, not capability work.

## deus-ex-goty-edition/gmdx

AE 1.2 tagged INI specifies SavePath=../GMDX_AE/Save and SaveExt=dxs. Author manual identifies Documents/Deus Ex/GMDX_AE with Kentie and permits alternative launchers. Wrapper forwards extra arguments. Kentie supports -localdata, per-file fallback and combined enumeration of install and Documents roots.

**Decision:** blocked-effective-unreal-save-root. Fixed Documents root omits still-readable install-local slots; preferExisting chooses one whole root rather than per-file precedence. Current launcher does not bind inner DeusEx.exe, effective INI/SavePath, wrapper arguments and Kentie file-manager policy. Blindly merging roots can override newer slots.

**Concrete requirement:** Capture actual inner Unreal launch/config and file-manager policy; resolve a verified single root or per-slot overlay with explicit precedence; reject unknown wrappers/custom roots/collisions and synchronously revalidate ownership. Alternatively prove a Documents-only contract with no local fallback slots.

**Limits:** Selected Windows GMDX AE 1.2 Lite only; no other GMDX versions, native Unix or Wine inheritance.

## deus-ex-goty-edition/playbound-hx-coop

Selected HX 0.9.89.4 has separate CoopSave configuration and HCC hxserver commandlet. Author changelog confirms server map-save handling; community guide corroborates dedicated-server payload. Earlier wiki claim that saves never exist is stale and is not used for this build.

**Decision:** server-managed-coop-state. HX.exe is the joining client route. Authority may reside in local HCC or PlayBound VPS; client root does not identify or quiesce that server. These are not portable client campaign files.

**Concrete requirement:** Separate hosting backup contract bound to actual server instance/run and effective HX config, with stop/flush lifecycle and exact save.ini/map payload validation. Do not copy whole HX.ini/User.ini network settings/password fields. No hosting changes in this wave.

**Limits:** Selected Windows 0.9.89.4 only; newer HXFix/HXCoop Steam-relay forks are different routes. Local hosting data remains separate from client saves.

## stalker-anomaly/gamma

Official FAQ names Anomaly/appdata/savedgames. Install guide creates separate GAMMA/Anomaly folders; MO2 asks which Anomaly to manage and launches Anomaly DX11. ModOrganizer.ini is rebuilt when folders move. Major-version save compatibility is not guaranteed.

**Decision:** blocked-active-mo2-anomaly-binding. External route accepts Anomaly launcher, DX9/DX11 binaries or GAMMA installer launcher. Its dirname/installDir does not bind active Anomaly directory, MO2 instance/profile or VFS redirects. verified-launch-root accepts only XR_3DA, not these routes.

**Concrete requirement:** Bind launched MO2 instance/profile to actual Anomaly engine, cwd/args and effective fsgame aliases; reject unknown VFS save redirects; select only validated savedgames payload with synchronous profile/config revalidation. A strict unchanged-package Anomaly contract could be narrower. Ancestor search from GAMMA installer is not proof.

**Limits:** No native Mac/Linux route inferred from Windows/Wine. No GOG or standalone Anomaly inheritance. Matching GAMMA content/mod version required.

## Evidence and validation

- [Source](https://github.com/tunbridgep/gmdx-vrsd-fork/blob/2faeaf5c4cbbf36c8da53ec69b76fb2e01ae267b/Docs/GMDX%20AE%20User's%20Manual.txt) — see companion source receipts for hashes and line/symbol references.
- [Source](https://github.com/tunbridgep/gmdx-vrsd-fork/blob/2faeaf5c4cbbf36c8da53ec69b76fb2e01ae267b/Installer/installer_offline_lite.nsi) — see companion source receipts for hashes and line/symbol references.
- [Source](https://github.com/tunbridgep/gmdx-vrsd-fork/blob/2faeaf5c4cbbf36c8da53ec69b76fb2e01ae267b/Installer/extras/DeusEx.ini) — see companion source receipts for hashes and line/symbol references.
- [Source](https://github.com/tunbridgep/gmdx-vrsd-fork/blob/2faeaf5c4cbbf36c8da53ec69b76fb2e01ae267b/Installer/extras/GMDX_AE.cmd) — see companion source receipts for hashes and line/symbol references.
- [Source](https://github.com/tunbridgep/gmdx-vrsd-fork/blob/2faeaf5c4cbbf36c8da53ec69b76fb2e01ae267b/Installer/include/common.nsi) — see companion source receipts for hashes and line/symbol references.
- [Source](https://www.kentie.net/article/dxguide/files/src/DeusExe-v8.1-src.zip) — see companion source receipts for hashes and line/symbol references.
- [Source](https://builds.hx.hanfling.de/testing/HX-0.9.89.4.zip) — see companion source receipts for hashes and line/symbol references.
- [Source](https://www.patreon.com/hanfling/posts/hx-testing-0-9-4-27384003) — see companion source receipts for hashes and line/symbol references.
- [Source](https://steamcommunity.com/sharedfiles/filedetails/?id=1948676361) — see companion source receipts for hashes and line/symbol references.
- [Source](https://github.com/Grokitach/Stalker_GAMMA/wiki/Technical-Support-FAQ) — see companion source receipts for hashes and line/symbol references.
- [Source](https://github.com/Grokitach/Stalker_GAMMA/wiki/Installing-GAMMA) — see companion source receipts for hashes and line/symbol references.

HX archive TLS is expired; public bytes were inspected in memory with certificate verification disabled, never executed, and are not an authenticity approval. The server-state conclusion is corroborated by the author release and community guide. No matching installed edition package was identified in supplied D:/GOG and D:/Games top-level inventories; no personal saves were inspected.

Run `node --test launcher/services/cloudCompletionF6.test.js`. These verify exact captured opt-outs, no base inheritance on all platforms, and rejection of these unbound routes by the current XR capability. They are guard/classification tests, **not successful synthetic restore or gameplay tests**. Source scratch moved to TEMP with SHA-256 verification; no upstream source vendored. No DB, pending/inventory, runtime or hosting edits.

Final validation: **5 passed, 0 failed, 0 skipped** on Windows. Platform values are injected; no native Linux/macOS execution claimed.
