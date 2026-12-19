# PlayBound launcher experience

## Adding a game

The admin editor opens the game's integration report after creation. Open /admin/games/<slug>/status to revisit it. Entries imported through other paths get the same checks when the report is generated. Review the 14 launcher checks independently of the general integration score. Configured means the metadata supports the route. It does not certify a physical play session.

| Check | What to supply or verify |
| --- | --- |
| Quiet startup | Store identity and a detectable game executable. Keep sign-in, updates and permission prompts accessible. |
| Launch artwork | A recognizable cover or landscape screenshot. Confirm the curtain can be dismissed while an external prompt is open. |
| Control Center | Actual control scheme and overlay hints. F9 or both bumpers opens Control Center while the launcher has focus. |
| TV navigation | Install and control metadata. Use F10, D-pad, A and B. Check search and dropdowns. |
| Display profile | On Windows identify the game executable before fitting, filling or integer scaling a supported window. Leave unsupported games on native display. |
| Launch preparation | Check each active edition and platform separately. Verify install detection, controller support and save locations. |
| Recovery | Confirm the correct settings file for each edition. Launch choices can be restored after a tracked session of at least 30 seconds. Graphics history keeps up to three distinct versions per supported file locally. |
| Session milestones | Check that play time and session counts follow the right edition. Keep provider achievements separate. |
| Library details | Add title, developer, artwork and editorial. Imported titles use a store ID or an explicit exact-title lookup. |
| Download queue | Confirm each route works. Pause and bandwidth limits cover direct PlayBound transfers. Steam progress is read only. Scheduling covers automatic game updates. |
| Game switching | Check focus and opt-in window previews against the actual game on Windows. Preview frames stay in memory. |
| Compatibility setup | Record hardware requirements, prerequisites and supported launch fixes. |
| Performance options | Use only game-supported options. CPU and memory are device readings. GPU metrics depend on available sensors. Windows FPS sampling needs PresentMon Console and a tracked game process. |
| Party launch | Check the correct leader, game, edition, versions and mods. Join when host starts is a one-time opt-in for a ready member and expires after 15 minutes. |

## Release checks

Keep STEAM_WEB_API_KEY and RETROACHIEVEMENTS_API_KEY on the platform server. Deploy the authenticated endpoints with the site before distributing the launcher. Check a public profile and an unavailable profile through both provider flows. Never ship the keys to clients.

Run the launcher unit suite and the experience, game-window, party-versions, graphics, library-import and local-overlay Electron tests. Test a packaged build with a controller and signed-in and signed-out store clients on each supported OS before claiming hardware coverage. Confirm a vendor prompt stays accessible and previews stop on closing the panel. Verify an opted-in party join with two devices, then change the edition and confirm it cancels.
