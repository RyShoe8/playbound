# Private campaign highlights

Use [the release gates](../../../docs/campaign-recaps.md) before enabling an event. Default behavior is unchanged. No global switch opts players in. Only the two human commanders on a listed Northline Red Alert duel can approve retaining that chapter's replay. Both must check the box when readying up. The server already generates a replay to verify results. Refusing the video leaves the usual scoring and cleanup in place.

## Components

1. The game host can hard-link the exact completed replay to a private handoff directory. The link stays there after the mission stops. A single uploader waits for the original link to disappear. The spool caps each recording at 64 MiB and holds 32 files. The uploader removes abandoned captures after 24 hours.
2. The existing conditional campaign score write stores a ticket with the accepted attempt and footer digest in event_campaigns. Reoffering that same file reconciles a lost dispatch. The queue lives in campaign_video_jobs. Unique IDs cover event, chapter, attempt, footer digest and edit version. Only the signed-in chapter participants can request the player or revoke the video.
3. The transfer broker verifies the file and footer separately. A disposable engine container reads only approved RA content and the private job directory. It simulates recorded orders twice. The first pass ranks spatially related damage by unit value and density. The second captures the selected shots. The simulation must agree with the accepted outcomes. An unresolved contest, empty battle, invalid footer or desync leaves just the written report.
4. The renderer draws animated PlayBound titles, player credits, event overlays and a final report with Cairo and Pango. FFmpeg encodes the graphics with an original audio cue and decodes the final file before handoff. The credentialed broker verifies bytes before sending. The API independently checks the stored size, digest and file signatures. The events cron delivers deduplicated inbox notices and handles retention. Browser and launcher links last five minutes. Removing a video stops new link issuance immediately. A URL already issued can remain usable until expiry.
5. Workers claim one job for 40 minutes with two attempts maximum. Pending jobs older than two hours are dropped. The scoring path waits for no video work. Scratch space is discarded on job exit. The cleanup sweep retires the private source and abandoned outputs after three days, and the chosen MP4 and poster after 30 days. A revoked job waits ten minutes for outstanding writes to expire before deletion. Keep the sweep and credentials running when disabling new events.

## Staging configuration

Keep tokens in the deployment secret store. Use independent random credentials of at least 32 characters. Do not mount them in the renderer or pass them to the browser. Disable public object access and exclude this prefix from public download mirrors. Use a private bucket with noncurrent versions and incomplete uploads expiring as well.

| Component | Configuration |
| --- | --- |
| Website | Existing S3_ARCHIVE_ENDPOINT, S3_ARCHIVE_BUCKET, S3_ARCHIVE_ACCESS_KEY_ID, S3_ARCHIVE_SECRET_ACCESS_KEY, S3_ARCHIVE_REGION. Require HTTPS, private path-style object access, Get/Put/Delete and restricted prefix listing for campaign-recaps/v1/. Set RECAP_INGEST_TOKEN and RECAP_RENDER_TOKEN. Keep PLAYBOUND_RECAP_EVENTS empty until ready. |
| Game host | Set PLAYBOUND_RECAP_SPOOL to a canonical absolute path outside the campaign root on its filesystem, mode 0700. A full or inaccessible spool must never prevent the game result. |
| Uploader | Run worker.py ingest with the spool owner's access. Set the same spool path, RECAP_SITE to the staging HTTPS origin, RECAP_ARCHIVE_HOST to the exact Rogly hostname and RECAP_TOKEN to the ingest credential. No archive credentials. |
| Render broker | Run worker.py render on separate Linux compute. Use the render credential for RECAP_TOKEN and the same origin and archive hostname. RECAP_RA_CONTENT must point at installed Red Alert Content/ra. Default RECAP_HEIGHT is 720. Set TMPDIR to a private, quota-limited volume with automatic orphan cleanup. Use one instance and low CPU/IO priority. |

Build the image from this directory as the unprivileged render service user. Install Podman with cgroup v2 limits and subordinate UIDs. The image build fetches the engine at a pinned commit and compiles a worker-only copy. Game assets are supplied separately. Confirm the runtime has no network, exposed display, GPU devices, host credentials or access to other jobs.

```sh
podman build --build-context brand=../../public/brand -f Containerfile -t localhost/playbound-recaps:20250330 .
python3 -B -m unittest -v test_recaps
python3 -B worker.py render --once
```

Run each broker as a supervised service without --once after testing. Check the existing event cron and the unique partial notification index on userId and dedupeKey. Provision queue indexes on (status, created), (status, notified, readyAt) and (nextClean) before widening the pilot. Do not use a Mongo TTL index that could discard storage cleanup instructions. Set PLAYBOUND_RECAP_EVENTS to a comma-separated list of approved event IDs only. Clearing this setting disables new captures and claims. Remove completed clips through either participant's private chapter controls.

## Titles and player credits

Use the website and renderer from the same release. The signed-off chapter supplies a roster with display names, seat numbers, bot flags, teams, outcomes and campaign wins through that chapter. Playback text is literal. Account IDs, login details and replay nicknames do not go into the titles. Keep all intermediate files private. The video and poster both show player names.

Northline accepts exactly one winning and one losing commander. The renderer binds them to the authenticated replay through the unique outcomes and client indices before reading events. Final hits count opposing actors reduced to zero health, including structures. Deployment credits use the opening positions. Engagement callouts feature the leader in nearby final hits, leaving tied shots uncredited. These are video annotations, independent of campaign scoring.

Dead Letter accepts only isolated bot exercises. The first two simulated players in the pair test are also labeled as bots. The production seat mapping for the scoreboard is available separately. Before enabling human ET videos, bind spectator slots to authenticated seats over time, redact game UI and userinfo, and add consent for every human to the ET capture path. Never reuse the fixture's connection order for people.

## Offline verification

- On Ubuntu the local graphics dependencies are python3-gi-cairo, gir1.2-pango-1.0, fonts-dejavu-core and FFmpeg. The container imports the PlayBound fonts and transparent logo from the brand build context. For an OpenRA recording provide input.orarep, Content/ra and story.json from storyFor. Include theme, chapter, mission, nextMap and the two-player roster. In a disconnected sandbox run OPENRA_ENGINE=/path/to/patched/engine python3 -B render.py /path/to/job --height 720. Inspect edit.json, the poster, the result screen and verified.json. Clip offsets use the source timeline. Add leadSeconds to locate them in the finished video. Never use --reuse-analysis on worker inputs.
- From the repository root run node platform/game-host/recaps/check_views.cjs /path/to/recap.mp4 with the platform and launcher dependencies and local Chromium installed. It exercises the actual components with stubbed network calls. Repeat on the packaged launcher and a physical phone before release.
- The local studio-benchmark.cjs accepts a Nucleas checkout and an isolated folder containing only action.mp4 and edit.json. It uses local FilmCraft with external requests blocked. Do not supply a raw recording, production tokens or any private player material. The editor imported the test and built the project. Its software export was stopped after eight minutes, so only FFmpeg runs automatically.
- For Dead Letter use the existing disposable, loopback-only game-host test environment with ET Legacy 2.86.2, its game data and Omni-bot. Run node checkCampaignServers.js --et --pair --recap-fixture in that namespace. Pass the resulting private folder to python3 -B recaps/et_fixture.py /path/to/et /path/to/fixture --output /path/to/new-output inside an isolated Linux environment with only loopback, no DISPLAY and Xvfb installed. The program creates its own virtual display. Use only trusted, generated six-bot recordings. Server demos can include userinfo, console commands and end-of-match UI. ET is an offline proof only. Verify scrubbing and camera behavior on each map before allowing any human ET uploads.

### Dead Letter capture quality

For ET Legacy 2.86.2, use native motion JPEG takes with a fixed 20 ms replay step. The renderer can take longer than the match on a CPU. Leave room for temporary AVI files (about 250 MiB for 25 seconds of Oasis at 720p). The command buffer runs twice per rendered frame in this build. Recheck this and the spectator event offset when upgrading the engine.

The fixture checks the server timestamps and frame count of each take, the count after concatenation, and the final MP4 with FFmpeg mpdecimate. It rejects gameplay with fewer than 30 visibly different frames per second on average, excluding the six-second result hold. This measures visual changes, not the server tick rate. With the original edit on Oasis the desktop capture yielded 160 distinct frames in 24.7 seconds. Native export yielded 1,212 in 24.72 seconds. Red Alert retains its separate 30 fps delivery setting.

## Measurement

A local game on Blitz with the normal and rush bots produced a full minute at 720p30 in 125.29 seconds. Analysis took 29.58 s, capture took 82.82 s and assembly plus verification took 12.88 s. The output measured 5,722,361 bytes. The engine reached the same winner and loser as the footer despite a zero final tick. This case also exercised an impact from a nuclear strike with no physical attacker location. No player campaign or real standings were changed.

Compare creation to readyAt in milliseconds, including both passes, verification and storage. Inspect tries, status, seconds, metrics.queueMs, metrics.analysis, metrics.capture, metrics.assembly, metrics.cpu, metrics.peakProcessKiB, metrics.bytes and plays. Stage and CPU times are seconds. Peak RSS is the largest child process, not total concurrent memory. Plays counts playback authorizations, not completed views. Multiply measured worker-hours per delivered recap by the actual host rate. Include failed attempts and storage in the monthly calculation.

A 38m 13s Red Alert skirmish on an Intel i3-10100F with Mesa llvmpipe and four software rendering threads took 73.56 s to analyze, 96.59 s to capture and 8.85 s to finish at 720p30. It used 293.6 CPU seconds and produced 10,212,646 bytes in 179.0 s, about 0.050 worker-hours for this run. The 1080p30 encode was 19,189,328 bytes and took 304.5 s after analysis. The two short repeat captures measured 0.975 SSIM. Verify real queue delay and end-to-end delivery over ten consenting duels spread across all five maps before changing the allowlist. Do not count bot exercises as human pilot results.
