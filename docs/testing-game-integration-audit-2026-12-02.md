# Testing game integration work — 2026-12-02

Scope: the 14 games returned with Testing status by the authenticated admin catalog. No publication/status changes, seed sync or physical gameplay tests were performed. Overall integration work remains incomplete; targeted live browser saves are recorded below.

## Browser changes saved

- The user identified Team Horay as Sephiria. Renamed that record to Sephiria / sephiria, preserved Testing status, and saved Windows/macOS Steam install links, four-player online co-op details and native controller support. Read back the renamed editor successfully.
- UnMech 3: saved the official Windows, Linux and macOS downloads as a direct-zip recipe. The recipe-only save confirmed no other fields changed. Owned MechWarrior 3 assets are still required.
- Deployed the controls-only editor in bd39a703. Saved Sephiria, Zeldamon and Pokémon Redstone controls through the browser; every save confirmed that no other game fields changed.
- Saved documented Frontline Zero, Caesar III and Disciples II keyboard/mouse controls using controls-only saves. Added Zeldamon's Controller Support feature to match its existing source-backed gamepad scheme.
- Added Frontline Zero's official Google Play and Apple App Store links. The browser version remains free; native app pricing is controlled by the stores. Steam/GOG remain announced rather than wired to nonexistent releases.
- Added macOS to UnMech 3's platform list to match its verified Mac archive.
- Corrected ARMA Remastered's outdated hosting note and saved native-controller guidance. Read-only VPS inspection confirmed the host agent is active and the PoseidonServer binary exists; no new human join test was performed.
- Saved Return of the Hylian's Windows, Apple Silicon, Intel Mac and Linux Solarus 2.1.4 runtime URLs, plus the official 1.2.1 quest as a data overlay. The recipe note explicitly requires launcher commit 1ae5241e.
- Changed Rallysimfans from a website handoff to the official Windows direct installer. Verified HTTP 200 and an MZ executable signature. The upstream installer still requires its data/setup workflow; this is not unattended game installation.

## Implemented locally

- Reticulating Splines: virtual-LAN party adapter using upstream TCP 20000 and manual direct join. The lightweight party registry mirrors the adapter. Upstream describes a client-hosted simulation, not an unattended dedicated server. Source: https://github.com/Realm667/Reticulating-Splines/blob/reticulating-splines/docs/multiplayer.md
- Frontline Zero: official-service party instructions; retain the existing browser launch route.
- Zeldamon: official co-op host/join instructions verified against the deployed `src/net/ui.js`; keyboard, standard gamepad and touch documentation.
- Pokémon Redstone: official co-op instructions verified against the deployed `src/main.js`; keyboard, touch and gamepad mappings are bundled and saved live.
- HyperDisc Arena: source-backed keyboard and controller bindings from the project's README, preserving live catalog overrides. Existing native Connect adapter and controller routing retained.
- Return of the Hylian: added to the Solarus quest-path resolver with missing-quest handling and native controller routing. Bundled control documentation includes engine defaults and quest-specific shortcuts. Solarus 2.1.4 loaded the 1.6-format quest and started simulation in a bounded eight-second no-video/no-audio smoke test without errors; this is not physical gameplay testing. The live engine/data recipe is now saved.
- Sephiria: explicit official-service co-op party instructions and native controller routing.
- Disciples II Gold: client-hosted DirectPlay virtual-LAN party instructions, including matching versions and local hotseat guidance; no fabricated dedicated server or launch arguments.
- OpenSC2K and Reticulating Splines: keyboard/mouse defaults read from each developer's `control_actions.gd`, bundled and saved live.
- WendyQuest: native controller routing and honest native-support guidance; exact button assignments remain undocumented.
- Rallysimfans: wheel setup guidance from its official installation manual; no guessed hardware axis numbers.

## Installer evidence

- OpenSC2K: existing GitHub resolver ranks assets for the host architecture. The version-check note naming an ARM64 asset does not establish that an x64 client installs it. Still requires owned SimCity 2000 assets.
- Reticulating Splines: Windows/Linux x64 and ARM64 archives plus the macOS universal DMG are saved in the live recipe. Both ARM64 URLs returned HTTP 200 with the release asset sizes. Downloads are pinned together at v1.0.0-beta.1, avoiding mismatched multiplayer versions and the upstream's prerelease-only `latest` endpoint failure.
- UnMech 3: downloaded official Windows, Linux and macOS packages and inspected archive contents. Executables are `UnMech3/UnMech3.exe`, `UnMech3Nix/UnMech3.x86_64` and `UnMech3Mac.app/Contents/MacOS/UnMech3`. The live direct-zip recipe is saved. First launch still requires owned MechWarrior 3 assets. Controls, party integration and dedicated hosting remain unresolved.
- Return of the Hylian: downloaded official `zelda-roth-se-v1.2.1.solarus`; contains `quest.dat` and quest scripts. Declares Solarus 1.6. Live runtime and overlay recipe saved; launcher packaging of the quest-path change remains outstanding.
- Caesar III and Disciples II Gold: retain GOG purchase/install routes. Documented controls are now bundled and saved live. Disciples party instructions are implemented, but physical client joining remains untested. Do not claim unattended purchase/download or dedicated hosting.
- ARMA Remastered: existing PoseidonGame/PoseidonServer integration, mod handling, virtual-LAN adapter and hosting recipe found. Local licensed installation includes Remastered Windows/Linux binaries. Hosting note and native controller guidance corrected; active agent and VPS binary verified read-only.
- Team Horay: the user confirmed Sephiria; corrected through the browser as recorded above.
- Frontline Zero, Pokémon Redstone and Zeldamon: existing browser launch flags verified. Do not invent desktop download packages.
- HyperDisc Arena: existing three-platform GitHub recipe and native controller/Connect routing retained. Do not enable browser online play: upstream currently requires desktop for online sessions.
- WendyQuest: existing Steam route; official listing confirms full controller support. No fabricated direct game archive.
- Rallysimfans: official direct-installer recipe saved; complete installation still involves upstream data/installer workflow. No unattended install is claimed.

## Remaining integration gaps

- UnMech 3: client archives are wired, but owned MechWarrior 3 data is required. The user confirmed they do not own a copy. The official site mentions a Linux server without providing verified public server package/CLI documentation; hosting and exact control mappings are not signed off.
- Packaging: launcher changes in 1ae5241e and b4a626c6 (including native Windows/Linux ARM64 selection) need a new launcher build. Live CMS saves do not update an installed launcher binary.
- Native support is documented for Sephiria, WendyQuest and ARMA Remastered without guessing button numbers. Exact device-specific mappings require upstream documentation or physical verification.

## Validation and delivery

Launcher controls and Solarus launch checks passed (9 tests), together with all 68 controller-configuration assertions. Multiplayer adapter and mirrored-party-registry tests passed (10 tests). TypeScript and targeted ESLint passed. No physical controller, client join or new dedicated-server tests performed.

An earlier attempted command to prepare a compare-and-set catalog wave was rejected by automatic approval review. No wave was applied; `catalog-wave.pending.json` remains empty. Subsequent authorized browser saves succeeded for Sephiria, Zeldamon, Pokémon Redstone, HyperDisc Arena, WendyQuest, Rallysimfans, OpenSC2K and Reticulating Splines. Local edits and tests also now run successfully. None of these games is declared physically play-tested by this audit.

Follow-up b4a626c6 is pushed to main and Vercel reported a successful deployment. The new ARM64 fields were then saved through the live recipe-only editor. Follow-up checks: 24 launcher control/download tests, 15 website recipe/download tests, 65 launcher security assertions, TypeScript and targeted ESLint passed. No game status or publication flag was changed.
