// Preserve the legacy campaign profile paths on the edition.
import type { LaunchFixes } from '../launchFixes';
export const unmech3Fixes:LaunchFixes={
  "saves": {
    "win32": {
      "path": {
        "directory": "%USERPROFILE%/AppData/LocalLow/Mech3org/UnMech3",
        "files": [
          "campaignProfile.json"
        ]
      },
      "verified": "Shipped source and platform roots reviewed; synthetic actual SaveData backup/restore passed; not gameplay tested.",
      "notice": "Offline campaign salvage profile only; not an in-mission snapshot. Settings, bindings, online profile and server sessions excluded. Default Unity root only; legacy Mac roots and Wine excluded. Use compatible builds. Native Unix requires a matching launcher build."
    },
    "darwin": {
      "path": {
        "directory": {
          "requires": "native-runtime",
          "path": "%HOME%/Library/Application Support/Mech3org/UnMech3"
        },
        "files": [
          "campaignProfile.json"
        ]
      },
      "verified": "Shipped source and platform roots reviewed; synthetic actual SaveData backup/restore passed; not gameplay tested.",
      "notice": "Offline campaign salvage profile only; not an in-mission snapshot. Settings, bindings, online profile and server sessions excluded. Default Unity root only; legacy Mac roots and Wine excluded. Use compatible builds. Native Unix requires a matching launcher build."
    },
    "linux": {
      "path": {
        "directory": {
          "requires": "native-runtime",
          "path": "%XDG_CONFIG_HOME%/unity3d/Mech3org/UnMech3"
        },
        "files": [
          "campaignProfile.json"
        ]
      },
      "verified": "Shipped source and platform roots reviewed; synthetic actual SaveData backup/restore passed; not gameplay tested.",
      "notice": "Offline campaign salvage profile only; not an in-mission snapshot. Settings, bindings, online profile and server sessions excluded. Default Unity root only; legacy Mac roots and Wine excluded. Use compatible builds. Native Unix requires a matching launcher build."
    }
  }
};
