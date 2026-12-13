# Game activity

The website and launcher read `GET /api/game-activity?game=slug&zone=America%2FChicago&offset=-360`. Both pages show game-wide numbers, including when viewing an individual edition. Keep the response private and uncached. It can include the current account's records and achievements. Authentication uses the website session or linked launcher token. There is no user ID parameter.

## Community data

Every 15 minutes at most, on demand for a game, the website computes a 30-day summary from completed session reports. No new periodic traffic, collection, cron or migration is needed. The window includes sessions ending in that period. Peak uses the portion of each interval inside the window, merges overlapping reports from the same identity and counts a departure before a simultaneous arrival. Playing Now keeps its existing separate calculation. Peak can lag until games exit, miss unreported exits and count anonymous installations separately.

The busiest hour counts starts of completed sessions within the window. Quarter-hour UTC bins retain their date so the viewer's IANA time zone handles daylight saving and fractional offsets. A dash indicates no data or a tie. Outbound browser links, legacy duplicate renderer events, bot records, rejected client clocks, incomplete closes and durations outside (0, 24 hours] do not contribute to recorded runtime.

## Personal data

Signed-in launches count toward sessions and first/last played. Completed reports supply runtime. New launchers subtract screen locks and sleep where the OS reports them. Ordinary idle time can count. New plays record the starting UTC offset. Older launches use the viewer's current offset for streaks and cannot unlock Night Owl without an observed offset. Rank compares recorded lifetime hours with at least ten signed-in players and refreshes hourly.

The 16 game achievements are calculated from retained events, including historical evidence where available. Streak unlocks at two days and tracks the best run. A current run can end today or yesterday. Night Owl covers midnight through 04:59 local time. In The Club needs a non-official edition. Safekeeper requires a captured snapshot or uploaded save. Party awards count distinct party IDs where two different signed-in players reported a launch of this game. Single-host streams with no second launch cannot establish that milestone. Client reports are suitable for cosmetic rewards only.

## Rollout and checks

Deploy the web API and pages before releasing the launcher. Existing clients can supply historical durations. Unique gameplay IDs, pause intervals, party launch IDs, exit status and install sizes require the updated launcher. Store handoffs require process detection. A child process can report a normal exit, nonzero code or signal. An observed disappearance after a process handoff has unknown status. Only managed installations inside the configured game root report total file bytes at installation or update. Symlinks are skipped. No input history or file paths are added.

In a test account, launch a managed game twice, confirm distinct gameplay IDs with matched start/end pairs, and compare both pages after exit. Check that sign-out hides personal rows. Test an offline retry and confirm one receipt per phase. Check a failed backup, successful snapshot, two accounts in one party and a repeated launch of the same party. A new game with no history should show dashes and locked badges.
