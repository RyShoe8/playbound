// Keep this registry browser-safe. Only the local operator command handles
// reservations, native recordings or account IDs.
export type CapturePlan = {
  editions: string[];
  files: string[];
  prepare?: "kart" | "rescue" | "goldeneye";
  window?: boolean;
  setup: string;
  check: string;
};

const observation = "observation.json";
const slots = "slots.json";
function plan(files: string[], setup: string, check: string, options: Partial<CapturePlan> = {}): CapturePlan {
  return { editions: ["official"], files, setup, check, ...options };
}

const filePlans = new Map<string, CapturePlan>([
  ["battlefield-1943", plan(["reborn.log", "names.json"],
    "Use Reborn 0.4.8.14. Save an independent names.json array with id, account, team and exact in-game name (name) for each human.",
    "Save one round’s results through the rotation message. Names alone cannot prove account identity.", { editions: ["reborn"] })],
  ["beyond-all-reason", plan(["battle.json", "battle.sdfz"],
    "Link both commanders by lobby ID. Use the replay allyTeamId as side. Record the map, game version and battle ID.",
    "Compare the battle report with the matching compressed replay. Exclude spectators from the roster.")],
  ["counter-strike-source", plan(["final.log", "room.json"],
    "Use de_dust2, de_inferno or de_nuke. Split 4, 6 or 8 players with Steam IDs evenly between CT and TERRORIST.",
    "Keep both team scores at the end of round 15 and the log close line. Record slots and sides independently in the room witness.")],
  ["dayz", plan(["survival.ADM"],
    "Use dayzOffline.chernarusplus with one squad of 2–12 players. Choose stay-alive, move-out or regroup.",
    "Record one closed UTC admin log segment with all squad members present at each position check.", { window: true })],
  ["dune-2000", plan(["first.dmp", "second.dmp", observation],
    "Before the CnCNet duel, record attempt, map, build and a players array of side and account pairs from the room.",
    "Keep both players’ original end reports. Check reporter IDs, finish ticks and defeat flags.", { window: true })],
  ["f-e-a-r-platinum", plan(["scoreboard.log"],
    "Use Combat Evolved. Match each player to their game UID before the round.",
    "Save one complete scoreboard. The reader compares team totals and cannot determine a winner from kills.", { editions: ["fear-evo-combat-evolved"] })],
  ["freeciv", plan([observation, "endgame.json"],
    "Record each nation’s player ID as its slot. Keep alliances and account assignments separate from the scores.",
    "Export the endgame header followed by one player packet per nation. Victory flags determine joint winners.")],
  ["goldeneye-source", plan(["final.json"],
    "Use GoldenEye 5.0.6 Team Deathmatch with balanced teams on sides 2 and 3. Prepare the private server order before play.",
    "Use the recorder’s final JSON for this attempt. Keep every round, including ties.", { prepare: "goldeneye" })],
  ["hypersomnia", plan(["result.json", "signature.txt"],
    "Pin the server’s public key in serverPublicKey before the match. Use the tournament name as the match and attempt ID.",
    "Keep the original result bytes and the detached hexadecimal signature. Reformatting the JSON changes the signed data.")],
  ["librecorsa", plan(["race.json", "grid.json"],
    "Link each driver to their car number on the starting grid. Preserve leading zeroes.",
    "Compare the final private race export with the independent grid. A qualifying session cannot stand in for a race.")],
  ["minecraft", plan(["before/world", "after/world"],
    "Use Java Edition. Set the world folder name, advancement ID, baseline and target. Link each player’s UUID.",
    "Pass two separate copies of the same world directory, each containing the full advancements folder. Replace world with its folder name.",
    { editions: ["java"], window: true })],
  ["no-more-room-in-hell", plan(["rescue.json"],
    "Use 1.1.5.0 on an nmo_ objective map. Set extract as the goal. Prepare the recorder with the human Steam roster.",
    "Collect the private recorder’s complete connection and extraction events, including the end of the rescue window.", { prepare: "rescue" })],
  ["planetside-2", plan(["facility.json"],
    "Record the zone as the map, world ID as goal.world and facility ID as goal.objective. Use string character IDs.",
    "Include both the ownership change and the capture events for the squad in one Census array.")],
  ["project-reality-bf2", plan(["round.PRdemo"],
    "Choose a conquest map such as black_gold:gpm_cq:64. Bind the two factions to sides 1 and 2.",
    "Use one finished Tracker recording with the complete ticket result.", { window: true })],
  ["quake-iii-arena", plan([observation, "games.log"],
    "Use an unmodified baseq3 team deathmatch or CTF server. Record red and blue client slots independently.",
    "Keep one game from initialization to final scores. Exclude substitutions and reused slots.")],
  ["red-eclipse", plan(["matches.json"],
    "Assign one human to alpha and one to omega. Record the exact map and match identifier.",
    "Save the server’s match history after a standard team duel without mutators.")],
  ["swat-4-gold-edition", plan(["coop.form", slots],
    "Use SWAT 4 version 1.1 with one squad. Choose mission or rescue-civilians.",
    "Collect the complete mission form and a separate slot-to-account map. Rescue requires the civilian objective.", { window: true })],
  ["sonic-robo-blast-2-kart", plan(["pb-kart-result.txt", slots],
    "Use the 1.6 dedicated host. Assign each racer a distinct side. Prepare the order in a fresh server home.",
    "Match the entire grid and finish times to the slot map. Client replays cannot confirm the result.", { window: true, prepare: "kart" })],
  ["star-wars-jedi-knight-jedi-academy", plan(["final.log", slots],
    "Link the red and blue teams to OpenJK client GUIDs before play.",
    "Save the complete final score block and independent client slot-to-GUID map.", { window: true })],
  ["star-wars-jedi-knight-ii", plan([observation, "games.log"],
    "Play team deathmatch or capture the flag. Record each human’s client slot and red or blue team.",
    "Include the initial connections, team assignments and final score block.", { editions: ["official", "jk2mv"] })],
  ["team-fortress-2", plan(["final.log", "room.json"],
    "Use koth_viaduct, koth_sawmill or koth_king. Split 4, 6 or 8 players with Steam IDs evenly between Red and Blue.",
    "Capture both team totals and the closing line when one side wins twice. Include a separate room witness with all slots.")],
  ["teeworlds", plan([observation, "final.snapshot", "teams.log"],
    "Use Teeworlds 0.7.5 TDM or CTF. Record red and blue slots from the debug log. DDNet uses another protocol.",
    "Decode the server demo to one uncompressed GAMEOVER snapshot. Include all team_join and leave messages without timestamps.")],
  ["rainbow-six-siege", plan(["replay.json"],
    "Use a custom Bomb match with five players per side. Use sides 0 and 1. Record the roster and match ID.",
    "Pass the complete replay export for a regulation finish. Overtime requires a separate review.")],
  ["total-annihilation-commander-pack", plan(["meta.json", "index.json", observation],
    "Record attempt, map, build and a players array of side and account pairs before the duel. Use player numbers as side strings.",
    "Set match to the replay hash for offline review. Use metadata and the timeline index from that same duel.", { editions: ["open-annihilation"], window: true })],
  ["unreal-tournament", plan(["ctf.log", slots],
    "Use UT 469 capture the flag. Bind the two teams to sides 0 and 1.",
    "Use the original closed server log and an independent slot-to-account map. Keep the original log encoding.", { window: true })],
  ["zero-k", plan(["battle.html", "battle.sdfz"],
    "Link both commanders by lobby ID. Use the zero-based ally team as side. Keep the battle number, map and game version.",
    "Use the battle results page and the matching compressed duel replay. Check the reported winner against the replay.")],
]);

export const captureGames = [...filePlans.keys()];

export function capturePlan(slug: string) {
  return filePlans.get(slug);
}

export function captureArguments(plan: CapturePlan) {
  return [...(plan.window ? ["START_MS", "END_MS"] : []), ...plan.files];
}
