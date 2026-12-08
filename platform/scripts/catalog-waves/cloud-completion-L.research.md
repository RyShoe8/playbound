# XDG configuration profiles

This wave adds native Linux save profiles for Necesse, RimWorld and Stardew Valley.
All use the `native-runtime` capability selector and XDG_CONFIG_HOME token. They
resolve to no directory in launcher 0.3.250 and require the next launcher release.
An absolute XDG override wins even before its directory exists; invalid relative
overrides fail closed. Standard HOME/.config is used only for unset/empty values.

Necesse and RimWorld expected values are the output of wave K, including its new
Mac profile. Consolidation must keep their original K guards and final L values;
do not send two operations for the same target in one database wave. Stardew is
guarded against its already-applied Windows/Mac catalog configuration.

Necesse and RimWorld evidence is recorded in K.research.md. Necesse's publisher
Auto-Cloud mapping explicitly selects LinuxXdgConfigHome/Necesse/saves; RimWorld
1.7.5028's inspected Bootstrap method explicitly reads XDG_CONFIG_HOME, then
unity3d/Ludeon Studios/RimWorld by Ludeon Studios. The filtered selections preserve
the already-reviewed native save contents. Stardew source and paired-farm evidence
is in reliability-saves-wave-B.research.md. These are reviewed default native
paths, not a claim of Wine, Flatpak, custom argument or server-hosted save support.

`launcher/services/cloudCompletionNative.test.js` exercises these final recipes
through actual SaveData snapshot/restore. Existing catalogSaves tests cover
Stardew's farm/SaveGameInfo pair and previous-day copies. No gameplay testing or
database update is implied. Player credentials and unrelated settings are not
selected.
