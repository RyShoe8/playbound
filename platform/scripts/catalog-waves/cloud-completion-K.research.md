# Native platform additions

Prepared December 7, 2026. Seven guarded operations add Linux recipes to Meteorite,
Morrowind/OpenMW (base and explicit OpenMW edition), and Unturned, plus Necesse and RimWorld on macOS and Barotrauma on both native platforms. Existing
platform profiles and non-save fixes remain byte-for-byte equivalent JSON values.
No database update is implied by this file. Every new Unix profile uses a
`requires: native-runtime` selector. Launcher 0.3.250 resolves that unknown shape
to no directory; new clients require an actual native executable. Catalog data
can therefore be staged without exposing an older client to host-OS/Wine confusion.

Meteorite 1.0.1 ships a native Linux download in the public install recipe.
[Saver.gd](https://github.com/Bauxitedev/meteorite/blob/a0f084c3430e62c0023b66cf86313b37e593cb58/scripts/singletons/Saver.gd)
selects `user://savegame.save`; its project name is Meteorite.
[Godot 3.0 X11](https://github.com/godotengine/godot/blob/3.0-stable/platform/x11/os_x11.cpp)
uses XDG_DATA_HOME, otherwise HOME/.local/share.
[The base OS implementation](https://github.com/godotengine/godot/blob/3.0-stable/core/os/os.cpp)
lowercases the engine directory to godot. The Unix user-data implementation adds
app_userdata/project-name. Only the campaign file is included.

[OpenMW's documented paths](https://openmw.readthedocs.io/en/stable/reference/modding/paths.html)
explicitly identify XDG_DATA_HOME/openmw/saves with HOME/.local/share fallback.
Existing reviewed `.omwsave` selection is preserved. The public installer does
not currently provide a Linux asset pattern; this recipe serves a located native
installation, not a claim of a newly working Linux installer. Custom config roots
and Flatpak sandbox environments not inherited by PlayBound are excluded. TES3MP
remains opted out. This does not cover original Morrowind saves.

[Unturned developer paths](https://github.com/SmartlyDressedGames/U3-SDK/blob/c8f74c43e229e0510f246b17c0650c050ae0d203/Assets/Runtime/Assembly-CSharp/Unturned/Files/UnturnedPaths.cs)
identify Windows and Linux roots as containing the executable and Unturned_Data;
macOS instead has an app bundle. Linux uses the previously reviewed single-player
DAT selection, with the same-account and character-slot restriction. The macOS
bundle root is not guessed from its executable directory.

Necesse's developer identifies the native Mac application-data root in
[the support thread](https://steamcommunity.com/app/1169040/discussions/0/3344417177391665757/?ctp=14).
[SteamDB's current mirror of its Auto-Cloud configuration](https://steamdb.info/app/1169040/ufs/)
explicitly selects `Necesse/saves`, recursive, and maps that directory to
MacAppSupport on macOS. This is mirrored publisher configuration, not an official
SteamDB affiliation. The Windows selection is unchanged. The Linux override is
LinuxXdgConfigHome, requiring the unreleased XDG_CONFIG_HOME capability; it is not
silently replaced with a hardcoded default. Standard native Mac saves are covered;
custom data paths remain excluded.

RimWorld's licensed Steam installation reports `1.7.5028 rev893`. Read-only
ILSpy 9.1 inspection of `Verse.GenFilePaths` in Assembly-CSharp.dll confirms the
macOS parent-of-persistent-data/RimWorld selection, the Saves child and `.rws`
extension. `RimWorldWaylith.Bootstrap.ResolvePersistentDataRoot` returns the Mac
Application Support/ludeon.rimworld directory, yielding Application Support/RimWorld
for the actual saves. Its Linux branch explicitly honors XDG_CONFIG_HOME;
that profile awaits the released resolver. Custom savedatafolder arguments are
not claimed. [Current Auto-Cloud configuration](https://steamdb.info/app/294100/ufs/)
independently agrees with the default roots. No game code was executed and no
private save content was read. Assembly-CSharp.dll SHA256:
`2c7329071431f108378cc1d2c2b0d2a3dcebd5d3053d7bd4f60684fd00966919`;
RimWorld.dll SHA256:
`4432738c21a09a891802885336bc196e10ae23c8500984506a95731861fe1515`.
The Windows assembly contains these OS branches; this is not an inspection or
execution of a native Mac package. Its default route corroborates the publisher
cloud configuration rather than asserting native gameplay acceptance.

Barotrauma's pinned
[SaveUtil.cs](https://github.com/FakeFishGames/Barotrauma/blob/f2e2ea89722f4a53345fa8354bdb3d28ffe3689b/Barotrauma/BarotraumaShared/SharedSource/Utils/SaveUtil.cs)
uses LocalApplicationData/company/game for the standard save root. `GetSaveFolder`
uses a custom SavePath first, then the standard root. The Mac legacy workaround
is only an additional load location, not the default save destination.
[.NET 8's Unix implementation](https://github.com/dotnet/runtime/blob/v8.0.0/src/libraries/System.Private.CoreLib/src/System/Environment.GetFolderPathCore.Unix.cs)
resolves Mac LocalApplicationData through NSApplicationSupportDirectory and Linux
through XDG_DATA_HOME with HOME/.local/share fallback. Invalid relative XDG values
fail closed in PlayBound instead of risking a different folder. Custom SavePath
and legacy install-local files are explicitly excluded. Existing campaign and
paired multiplayer-character patterns are reused; the fixture restores both.

Validation: `cloudCompletionNative.test.js` exercises all seven recipe operations
with temporary files, snapshots and restores selected progress, preserves changed
preferences, and checks removal/explicit opt-out. This is synthetic testing on
Windows, not native gameplay acceptance. Native rules must not be applied to a
Windows executable through Wine: the accompanying launcher guard disables that
unsafe host-OS inference. That guard requires a new launcher release. No Wine
prefix save support is claimed.
