# Where PlayBound looks for installed games

Steam manifests can identify installed games on custom drives even when the folder name differs from the title. Loose games found in conventional folders appear for review. A folder name alone cannot establish that a game is installed.

## Linux

- Steam client roots include `~/.local/share/Steam`, `$XDG_DATA_HOME/Steam`, `~/.steam/root`, `~/.steam/steam`, `~/.steam/debian-installation`, `~/.var/app/com.valvesoftware.Steam/.local/share/Steam`, and `~/snap/steam/common/.local/share/Steam`. The launcher reads additional library locations from `steamapps/libraryfolders.vdf` and checks their app manifests against installed directories.
- Native game menu entries come from `$XDG_DATA_HOME/applications`, the application directories under `$XDG_DATA_DIRS` (normally `/usr/local/share` and `/usr/share`), user and system Flatpak exports, and `/var/lib/snapd/desktop/applications`. Detection requires a supported launch command.
- Loose game roots include `~/Games`, `~/GOG Games`, `~/Games/Heroic`, `~/Games/Legendary`, `$XDG_CONFIG_HOME/itch/apps`, `$XDG_DATA_HOME/itch/apps`, and `~/.var/app/io.itch.itch/config/itch/apps`. Candidates include executable AppImages, executables named after their game folder, and GOG installations with both an executable `start.sh` and a `gameinfo` entry.
- Removable library roots are checked under `/media/<user>/<volume>` and `/run/media/<user>/<volume>`.

## macOS

- Native bundles are checked in `/Applications`, `~/Applications`, and `/Volumes/<volume>/Applications` using the bundle's game category.
- Game-folder review includes `/Applications/Games`, `~/Applications/Games`, `/Applications/GOG Games`, `~/Applications/GOG Games`, `/Users/Shared/Epic Games`, `~/Library/Application Support/itch/apps` and the same home Games, GOG, Heroic and Legendary folders listed above.
- Steam starts at `~/Library/Application Support/Steam` and follows its library configuration.

## Both platforms

- The scanner checks Legendary's `installed.json` and Heroic's `legendaryConfig/legendary/installed.json`, `gog_store/installed.json` and `nile_config/installed.json`. Heroic roots include the native config directory, macOS Application Support, and the Linux Flatpak config directory. Absolute installation paths recorded there can point outside default libraries. Only locally recognizable native launch targets become review candidates. [Heroic troubleshooting](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher/wiki/Troubleshooting)
- On mounted volumes, Steam manifests are checked directly at the volume root and under `Steam`, `SteamLibrary`, and `Games/SteamLibrary`. The scanner also checks `Games`, `GOG Games`, `Heroic`, `Games/Heroic`, and `itch/apps`, plus macOS Applications game subfolders.
- For portable games in another location, choose the parent library with the launcher's folder picker. Windows executables inside Wine, Lutris, Bottles or CrossOver prefixes can require a particular runner, working directory and arguments. These conventional prefix locations are useful for troubleshooting: `~/.wine/drive_c`, `~/.local/share/bottles/bottles`, `~/.var/app/com.usebottles.bottles/data/bottles/bottles`, and `~/Library/Application Support/CrossOver/Bottles`. The presence of a prefix alone does not identify a playable title.
