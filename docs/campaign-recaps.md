# PlayBound campaign recaps

**OpenRA private pilot · Wolfenstein ET offline camera exercise**

See the [worker setup and verification guide](../platform/game-host/recaps/README.md) for configuration, tests, measurements and release gates. New capture is disabled by default. The automatic path uses native FFmpeg. Nucleas remains optional for editorial work.

Give both commanders a short, watchable account of the same battle. After a mission, the score, field report and next chapter appear immediately. When the video is ready, an inbox notification takes each player straight to the clip. Nobody has to leave a PC running or record their screen.

**Keep Nucleas for editing and test it for automatic assembly.** PlayBound owns the match, footage, game-specific camera work and player access. Prove CPU capture and a complete cut with native FFmpeg first. Then give Nucleas the same short clips and timeline. Choose one production assembly path based on quality, cost and reliability. No model calls, GPU reservation or public sharing in the pilot.

## First playable example

Use **Northline, chapter 1 of 5, Blitz**. Two authenticated commanders play one Red Alert duel on the existing campaign build. The clip should explain the outcome even to the player who lost sight of the other army.

| Time | What the players see | How to select it |
| --- | --- | --- |
| 0–4 s | Northline title over live terrain, chapter and both commanders | Use the campaign template and player display names. |
| 4–12 s | The two opening positions in quick succession | Follow observed construction or early movement. Label accelerated footage. |
| 12–22 s | First contact | Start just before opposing units first exchange damage. Hold through the response. |
| 22–39 s | Main engagement | Frame the densest exchange by contested unit value and proximity. Give the viewer time to see both sides. |
| 39–54 s | The closing push or last defense | Choose a distinct late engagement. Show a resignation accurately if the game ends without a final attack. |
| 54–60 s | Result and campaign standings through this chapter | Use the accepted winner and series score. Tease Sidestep next. On Pitfight, show the final standings instead. |

This is an edit guide. A short surrender gets a short report. If nothing meaningful can be shown, keep the written result. Never replay a fight twice to fill time, manufacture a comeback or infer kills from a victory.

## 1. Prove a CPU can capture the game

Start with one consenting test duel or a previously saved, authorized server recording. Keep this experiment off the game server. No production catalog edits or changes to the player installation.

1. **Save a complete replay.** [campaignRooms.js](../platform/game-host/campaignRooms.js) enables recording, reports the tail and removes the room directory on stop. Preserve the exact closed `.orarep` selected for that report before cleanup. Start with an isolated fixture. Keep the full-file SHA-256 and the accepted metadata identifier separate. [openraReplay.ts](../platform/src/lib/events/openraReplay.ts) derives the current match ID from metadata alone.
2. **Pin playback.** Match `release-20250330`, the `ra` mod, content and map UID in [campaignMissions.ts](../platform/src/lib/events/campaignMissions.ts). Run an isolated Linux worker with no GPU device, a virtual display, [Mesa LLVMpipe](https://docs.mesa3d.org/drivers/llvmpipe.html) and virtual audio. Record the actual GL renderer, CPU model, thread limit, peak RAM and engine version. Fail visibly on missing content, incompatibility or sync errors.
3. **Capture a 15-second engagement.** For this test only, specify the camera position and tick range manually. Hide chat, observer controls, cursor and identifying overlays. Use game effects if cleanly capturable. Disable game music and narration. Encode H.264/AAC, 1080p at 30 fps, with native FFmpeg. Try 720p30 if necessary.
4. **Prove motion and repeatability.** Decode the output, inspect the action and audio, and repeat from a cold start. Check that explosions and major units appear at the same game ticks. Count dropped or duplicated frames and measure audio drift. If real-time capture stutters, test a worker-only engine build that exports frames against the simulation clock before recommending a GPU.

**First decision.** Proceed once two runs capture the same engagement smoothly, with correct timing and no private information. Record total time from starting the client, including the run-up to the selected moment. A fast encode alone tells us very little about cost.

## 2. Find the action and direct the camera

OpenRA provides [replay and spectator support](https://www.openra.net/about/). Its [pinned replay reader](https://github.com/OpenRA/OpenRA/blob/release-20250330/OpenRA.Game/Network/ReplayConnection.cs) feeds packets into the simulation. The current PlayBound footer reader verifies outcomes. A timeline of battles and camera targets still needs to be built.

- **Analysis pass.** Instrument a replay-only observer on the worker. Gather simulation ticks, ownership, world coordinates, damage, destruction, construction and coarse army positions where available. Verify what each hook actually reports against a watched duel. Keep the simulation unchanged. Reject a desync or conflict with the accepted result.
- **Selection.** Group nearby damage events over rolling time windows. Rank by value lost on both sides, action density, important structures and proximity to the end. Deduplicate overlapping time ranges. Select distinct early, middle and late moments in chronological order. Prefer a human-readable sequence to three nearly identical base explosions.
- **Camera pass.** Play forward in one run, accelerating gaps where reliable. Do not assume arbitrary seeking. Frame the participants with margin, clamp to map edges, hold before contact and through the consequence, and cut between distant locations. Avoid chasing individual units. Keep a wide fallback for uncertain positions. Measure full-match simulation time on long games.
- **Reusable edit.** Save a versioned list of clip IDs, source ticks, crop, playback speed, audio levels, captions and output duration. Keep game-specific coordinates and replay details inside the worker. Use the Northline operations theme, high-contrast names, team labels and approved audio only. The editable text recap stays independent of the video.

**Acceptance.** Both commanders can identify the action, the ending and the campaign score without narration. Check all five maps, a quick resignation, a long stalemate, an off-center fight and a match with widely separated battles. The same inputs must select the same moments.

## 3. Decide where Nucleas earns its keep

Produce a complete reference cut with [native FFmpeg filters](https://ffmpeg.org/ffmpeg-filters.html). Then import the same selected clips into a private Nucleas test project, assemble the equivalent FilmCraft timeline and use **Render in background**. Skip the AI production flow. No custom production API is needed for the comparison.

| Compare | What to measure |
| --- | --- |
| Playback quality | Legibility on a phone, camera continuity, cut accuracy, audio sync and clean opening and closing frames |
| Speed and cost | Queue wait, replay analysis, capture, assembly, upload, CPU-seconds, peak memory, temporary disk and bytes transferred for each successful recap |
| Operational impact | Failed jobs, interference with other Video Studio work, cleanup and retries after interruptions |
| Creative benefit | Whether someone can improve a reusable title, transition or overlay without changing game code |

The [Video Studio queue](https://github.com/RyShoe8/nucleas/blob/c817333bb90a78fcd34559c92d533284f15e9749/docs/VIDEO_STUDIO.md) accepts up to 32 inputs totaling 256 MB, with a 500 MB output cap and one background render at a time per worker. Its [worker](https://github.com/RyShoe8/nucleas/blob/c817333bb90a78fcd34559c92d533284f15e9749/services/ai-runtime/videoRender.ts) expects Nucleas-owned callbacks and approved media paths. Confirm the deployed worker and queue capacity before relying on them.

**Proposed decision rule.** Use Nucleas automatically if its output meets the quality and delivery targets, needs no human approval per private recap, and leaves ordinary studio work responsive. Build a narrow authenticated import and status adapter through Nucleas' existing queue only after that win. Limit it to the PlayBound project and approved clips. Verify output before copying it into PlayBound's private library. Otherwise use FFmpeg automatically and Nucleas for designing templates and optional editorial cuts. Avoid running both renderers for every match.

## 4. Connect the verified result to a durable job

```mermaid
flowchart LR
  A[Closed server replay] --> B[Private temporary copy]
  A --> C[Existing result verification]
  C --> D[Save score and advance chapter]
  D --> E[Match accepted result to copy]
  B --> E
  E --> F[CPU analysis and capture]
  F --> G[Selected assembly worker]
  G --> H[Validate MP4 and store on Rogly]
  H --> I[Field report and inbox]
```

- **Handoff.** With recording enabled for the pilot, stage the exact file in a bounded private spool outside the mission directory before `forgetMission`. Use a same-volume atomic handoff after close where possible. Associate the opaque reference with attempt, map, build and footer identity. Never accept a replay path from a browser. A full spool, network outage or failed copy must leave scoring and room shutdown intact.
- **Durability.** In [campaignAutomation.ts](../platform/src/lib/events/campaignAutomation.ts), save the pending video request alongside the accepted chapter in the same conditional write. Match it to the staged file asynchronously. Reconcile missed dispatches from durable state. Expire unclaimed copies from canceled, timed-out or rejected matches. Keep jobs outside the campaign document so later edits cannot overwrite worker state.
- **Idempotency.** Uniquely key an output by event, chapter, attempt, match ID and edit version. Use an expiring worker lease, bounded retries and a run identifier that rejects late completions. Recheck evidence before publication. Duplicate polls, retries and re-edits must never award achievements, advance progress or send a second notification.
- **Isolation.** Start one low-priority job at a time on separate compute with CPU, memory, disk and time limits. Run game playback without storage credentials or outbound network access. A separate service handles scoped transfers. Keep raw replays, clips and private MP4s under separate PlayBound prefixes on Rogly. Never send raw replays into Nucleas. Validate byte count, checksum, decodability, duration and expected tracks before marking ready.

## 5. Make the result easy to watch

Add the same chapter-level video state to [web and mobile](../platform/src/components/events/CampaignProgress.tsx) and the [launcher](../launcher/renderer/campaign.js). Keep the next operation and ready controls usable throughout.

| State | Player experience |
| --- | --- |
| Preparing | Written report now, with a quiet “Making highlights” indicator. No progress estimates until measured. |
| Ready | Poster, duration and one **Watch highlights** button. Inline playback, optional fullscreen, audio toggle, captions for meaningful text, keyboard controls and touch targets. Stop playback on navigation. |
| Unavailable or expired | Keep the full written report. No empty player, broken thumbnail or prompt to replay the match. |

Notify each eligible human once through the existing inbox. Deep-link to the chapter, check current membership on every playback request and issue a short-lived URL with seek support. Exclude chat, voice, credentials and raw profile identifiers. Keep pilot clips private. Show participants the recording terms before launch and allow opting out without blocking play. With either player opted out, skip video for the duel.

**Proposed pilot retention.** Delete unclaimed captures within 24 hours, source files and intermediates within 72 hours of completion or terminal failure, and videos after 30 days. Bound stuck jobs as well. Support deletion and revocation. Clean up any Nucleas copies separately and verify that its project retention can honor these limits before enabling automatic imports.

## 6. Release gates and second game

1. **Offline fixture.** Two successful 15-second captures, then one watchable automated Blitz recap with a cost breakdown. No deployment needed.
2. **Private pilot.** Run at least ten completed duels across the five maps, including short and long matches. Start with a proposed goal of delivery within five minutes for a typical match and ten minutes for nine out of ten. Report actual times and worker utilization. Include queue wait and both replay passes. Test 720p before requesting hardware.
3. **Failure drills.** Interrupt capture, lose an upload, fill temporary storage, replay a callback, revoke access mid-job and simulate an unsupported build. Require zero incorrect results, duplicate messages, leaked videos or delayed room cleanup. Exercise playback on narrow mobile, desktop web and the packaged launcher.
4. **Limited rollout.** Gate by game, edition, build and template. Track queue age, per-stage duration, CPU time, peak memory, success rate, storage and playback starts. Disable new jobs independently of campaigns. A backlog should drop optional renders before it affects gameplay. Estimate monthly compute using measured worker-hours per successful recap and the actual host rate.
5. **Wolfenstein ET next.** Prove server demo recording and playback on the pinned ET Legacy build, then align kills, objective events and named bots to demo ticks. The current score file alone cannot locate those moments. Reuse the job, edit, delivery and privacy controls. Give Dead Letter its own camera rules and visual style.

The first review should include an actual 15-second capture, the CPU and memory measurements, and the biggest remaining technical risk. A polished title sequence can wait until the game footage works.
