// Anonymous observer output never enters the reservation or scoring pipeline.
// Keep the client exposed by the admin command tied to the exact edition.
export const observationPlans = new Map([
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
