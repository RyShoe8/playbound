// Anonymous observer output never enters the reservation or scoring pipeline.
// Keep the client exposed by the admin command tied to the exact edition.
export const observationPlans = new Map<string, { edition:string; setup:string; replay?:boolean; command?:string }>([
  ["assaultcube", {
    edition: "official",
    setup: "From a closed CTF report, copy the Game status line containing game finished and its two Team totals, in order. Omit the log prefix and all player rows."
  }],
  ["barotrauma", {
    edition: "official",
    setup: "Use Gamesession.xml from two private multiplayer saves, before and after the first crossing of the selected route. A location change alone cannot establish who was aboard.",
    command: "python scripts/observe-saves.py barotrauma before.xml after.xml"
  }],
  ["battlefield-1942-anthology", {
    edition: "official",
    setup: "Use a closed single-round BF1942 XML event log for a ticket win. A time limit can also end a round. Keep the victory type for manual review.",
    command: "python scripts/observe-saves.py battlefield-1942-anthology round.xml"
  }],
  ["bombsquad", {
    edition: "official",
    setup: "In a private two-team activity, call observe(results) from game-host/pb_ballistica_review.py on the final GameResults. Keep only PB_BALLISTICA_REVIEW."
  }],
  ["counter-strike-2", {
    edition: "official",
    setup: "Use a closed 2v2 or 5v5 server demo from a trusted test host. Run with demoparser2 0.42.2 installed in an isolated Python environment. A disconnect or restart requires a fresh attempt.",
    command: "python scripts/observe-cs2.py match.dem"
  }],
  ["hedgewars", {
    edition: "official",
    setup: "Load game-host/pb_clan_review.lua at the end of a private Lua style on both clients. Save one PB_CLAN_REVIEW line from each console in the same text file. Both clients must agree. Keep the scheme and seed with the replay."
  }],
  ["medal-of-honor-allied-assault", {
    edition: "openmohaa",
    setup: "For one English OpenMoHAA objective round, copy only the final Axis win!, Allies win! or It's a draw! message from the round transition. Never use a chat line. This identifies the round outcome alone."
  }],
  ["re-volt-rvgl", {
    edition: "rvgl-online",
    setup: "Start RVGL with -sessionlog. Copy one Results row and all its driver rows to race.csv. Use a completed race with unique names and no flagged finishes. Confirm laps separately.",
    command: "python scripts/observe-saves.py re-volt-rvgl race.csv"
  }],
  ["unreal-tournament-2004", {
    edition: "official",
    setup: "For a stock xCTFGame, keep NG, SG, all T and EG rows from one match in order. Save the tab-separated excerpt as UTF-8. Compare the flag count with the final scoreboard."
  }],
  ["ysoccer", {
    edition: "official",
    setup: "From a private server trace, save one JSON array of stateId transitions and stats arrays in order. Start at INTRO and end at END. Use the goals fields from both teams. Scores do not settle a penalty shootout."
  }],
  ["morrowind", {
    edition: "tes3mp",
    setup: "Copy the same TES3MP world.json before and after delivering the package to Caius. Use a fresh shared journal. This checks the world milestone only.",
    command: "python scripts/observe-saves.py morrowind before.json after.json"
  }],
  ["openttd", {
    edition: "official",
    setup: "Include game-host/pb_goal_review.nut in the private GameScript. Call PBGoalBefore(id) and PBGoalAfter(ticket, id) around SetCompleted. Copy the PB_GOAL_REVIEW line without the log prefix."
  }],
  ["trackmania", {
    edition: "official",
    setup: "For legacy Time Attack, save one JSON array of XML-RPC [method, params] pairs. Include BeginMap, BeginMatch, PlayerFinish, EndMatch and EndMap. Keep logins local. Script-mode rankings without BestTime cannot be checked."
  }],
  ["alien-swarm", {
    edition: "alien-swarm-reactive-drop",
    setup: "Use the private SourceMod observer on Reactive Drop. Keep the begin line through mission_success or mission_failed."
  }],
  ["earth-2140-trilogy", {
    edition: "opene2140",
    setup: "Use one complete OpenE2140 server replay on a fixed map with human players. Compare the individual outcomes with the final scoreboard.",
    replay: true,
  }],
  ["fistful-of-frags", {
    edition: "official",
    setup: "Keep the SourceMod begin line, each numbered round and game_end. Compare the scores with the scoreboard. A round winner cannot settle the match."
  }],
  ["openspades", {
    edition: "official",
    setup: "Run the private piqueserver CTF observer. Keep the single PB_CTF_REVIEW line after the winning capture."
  }],
  ["rollercoaster-tycoon", {
    edition: "openrct2",
    setup: "Run the OpenRCT2 observer in a fresh test park. Keep the PB_PARK_REVIEW line from completion or failure."
  }],
]);
