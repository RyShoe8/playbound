# Julius macOS bundle review

Actual official `julius-1.8.0-mac.dmg` downloaded and statically extracted; no installer or game executed. The frozen Julius module, tests and existing wave were not changed. No macOS recipe was activated.

The bundle contains `julius.app/Contents/MacOS/julius`, a universal Mach-O executable, SHA256 `210e4bbe38b61de78f745095b07c2c76841941e3587bac785e8d077344f07b43`. It contains the persisted-folder startup branch. `Contents/Info.plist` declares version 1.8.0 and CFBundleExecutable `julius`; SHA256 `a3c895ea13094b98c7f20b729beb7dc18ef0141c8c9a4d057fa4dd2264327fb6`. It contains **no SDL_FILESYSTEM_BASE_DIR_TYPE override**.

The shipped framework reports SDL 2.32.8. Its exact release source was reviewed and pinned in the companion JSON. SDL_GetBasePath defaults to the bundle's **Contents/Resources**, not Contents/MacOS. SDL_GetPrefPath takes the native user Application Support directory, then appends `bvschaik/julius/`. Therefore `data_dir.txt` normally resides at `~/Library/Application Support/bvschaik/julius/data_dir.txt`. Use the authoritative native Application Support value in runtime context rather than assuming HOME matches Foundation's domain lookup.

A safe extension is feasible: extend the Julius rule/schema to Darwin, pin the actual executable and Info.plist, validate the `.app/Contents/MacOS/julius` layout and derive its Resources directory. Retain explicit-argument → actual cwd → SDL Resources → saved-folder precedence. Boundedly verify the plist's reviewed identity before accepting the Resources convention; a changed plist can legally change SDL's base to the bundle or parent. Preserve the existing asset/preference validation and prelaunch binding, and test altered plist/layout, wrong binary, preferences, missing save payload with installed assets, and lifecycle changes. The shipped SDL binary/framework metadata hashes are also recorded for build provenance.

Current helper/schema deliberately reject Darwin. This pass establishes the previously missing bundle evidence; enabling it still requires the scoped helper/schema extension and synthetic integration tests. It does not require a guessed save directory or whole-profile backup.

Source: [official Julius v1.8.0 release](https://github.com/bvschaik/julius/releases/tag/v1.8.0), [SDL base-path contract](https://wiki.libsdl.org/SDL2/SDL_GetBasePath), and the exact SDL source URL/hash in the companion JSON. A full 7-Zip archive reader was extracted from the official tool package to inspect the DMG; neither its installer nor Julius was run.
