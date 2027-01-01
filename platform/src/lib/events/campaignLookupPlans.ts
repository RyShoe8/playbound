// Provider checks run only in the private operator CLI. The browser receives
// instructions, never a roster, credential or provider response.
export const lookupPlans = new Map([
  ["dota-2", {
    setup: "Link ten numeric Dota account IDs to their seats. Use map dota and five players on each side, radiant and dire.",
    check: "Use the numeric match ID supplied by the lobby. Compare all ten slots. OpenDota does not prove which PlayBound attempt or build produced the match.",
  }],
  ["league-of-legends", {
    setup: "Link ten Riot PUUIDs, five on side 100 and five on 200. Reserve a custom game. Record the numeric map ID, exact game version and routing region (americas, asia, europe or sea).",
    check: "Use the provider match ID, including its platform prefix. Match V5 needs RIOT_LOL_API_KEY in the operator environment. Reject early surrenders and incomplete games.",
  }],
  ["hawken-hawkening", {
    setup: "Link the pilot GUIDs to sides 0 and 1. Record MapID and set goal.objective to siege, tdm or missile-assault.",
    check: "Use the 32-character match ID. Only the first roster member’s most recent 20 results are checked. Creation time cannot prove finish time.",
  }],
]);
