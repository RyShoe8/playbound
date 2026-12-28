// Read only on the server. Older clients ignore new fields, and newer
// launchers only show the picker when the availability response advertises it.
export function experienceRollout() {
  return {
    plans: process.env.PLAYBOUND_PARTY_PLANS !== "0",
    calls: process.env.PLAYBOUND_PARTY_CALLS !== "0",
    wideArt: process.env.PLAYBOUND_WIDE_ART !== "0",
    groupGames: process.env.PLAYBOUND_GROUP_GAMES !== "0",
    sessionSummary: process.env.PLAYBOUND_SESSION_SUMMARY !== "0",
  };
}
