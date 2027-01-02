import type { ServerOption } from "../gameHost/catalogSnapshot";
import { scoringPath } from "./campaignScoring";
import { capturePlan } from "./campaignFilePlans";

// These probes identify a test target, never an installed recorder or a result.
// The host key and the client edition can differ, notably for TES3MP.
type Target = {
  client: string;
  host: string | null;
  before?: string;
  control?: string;
  build?: string;
};
function probe(before: string, control: string, client = "official", host: string | null = client === "official" ? null : client): Target {
  return { before, control, client, host };
}

export const hostTargets = new Map<string, Target>([
  ["arma-3", probe(
    "Use an unmodded mission. Save the mission instance, initial sector owners and each player's UID and side before the first capture.",
    "Restart the mission after a sector changes hands. Require the winning side from the mission end event for that same instance. Exclude the restarted round.")],
  ["firestorm", probe(
    "In an authorized private test, bind the server and map to one round. Record both teams and their player IDs before the first objective.",
    "Change maps before the round ends. A directory refresh or a map change cannot establish the winning team. Require a final result from the host.")],
  ["medal-of-honor-allied-assault", probe(
    "Use the OpenMoHAA client on the base server. Choose an objective map and record the attacker's side, round and player identities before the first objective.",
    "Reconnect a different player in an occupied slot after a disconnect. Use the objective finish event and the new roster. Never credit a player by slot alone.", "openmohaa", null)],
  ["7-days-to-die", probe(
    "Pin the world, blood moon night and characters alive at dusk. Link each character to a player.",
    "Kill a character and respawn before dawn. Being online at sunrise must not count as surviving the night.")],
  ["ark-survival-evolved", probe(
    "Record the Evolved build, map, save generation, tribe and survivor IDs before starting a boss encounter.",
    "Add a survivor to the tribe after the fight. Tribe membership alone must not award the kill.")],
  ["ark-survival-ascended", probe(
    "Pin the Ascended server build and world. Map the platform accounts to the survivors entering the arena.",
    "Transfer an existing survivor with the unlock. Require a new victory in this world, separate from Evolved.")],
  ["enshrouded", probe(
    "Record the shared quest stage and who enters the objective area before the final step.",
    "Join the world after the quest completes. Check that the shared unlock cannot credit a late arrival.")],
  ["palworld", probe(
    "Identify the tower, world and squad before entry. Keep the player list and the event that closes the encounter.",
    "Fail the tower and return to base. The same players can appear in the server list after a win or a loss.")],
  ["project-zomboid", probe(
    "Choose a survival interval. Record the world clock, account and character at the start.",
    "Die, create a new survivor on the same account and reconnect. Check character continuity through the full interval.")],
  ["quake-ii-enhanced", probe(
    "Use the Original server only. Pin its protocol, map and player slots before the round.",
    "Restart the map before scoring. Require the original round’s final scores. Never apply this test to Enhanced.", "original")],
  ["renegade-x", probe(
    "Record the map, teams and base structures before play. Follow players through team changes.",
    "Compare a base destruction win with a time limit finish. Check the final team outcome before travel.")],
  ["rimworld", probe(
    "Reserve the Together colony, save revision and request ID. Record who accepts the request.",
    "Restore a save from before the request. Require a resolution for that request in the same history.", "rimworld-together")],
  ["rust", probe(
    "Bind the objective and players to this map and wipe. Record the start of the encounter.",
    "Repeat after a wipe with the same map seed. Reject old events and sleepers without participation.")],
  ["satisfactory", probe(
    "Record the current Space Elevator phase and active builders in a copy of this factory save.",
    "Reload a factory already at the target phase. Check for a new delivery by this group.")],
  ["space-station-14", probe(
    "Record the base server’s round ID, character assignments and objectives. Keep Frontier Station separate.",
    "Restart the shift before the result. Require completed objectives for the right characters, including replacements.")],
  ["trackmania", probe(
    "Pin the game version, race mode and track identifier. Follow each driver from the start.",
    "Check a lap finish and a retirement against the final race classification before rotation.")],
  ["unfortunate-spacemen", probe(
    "Record the round and starting roles. Track who remains eligible for rescue as roles change.",
    "Disconnect a survivor before rescue. Confirm the final outcome and eligible humans across a monster win and a rescue.")],
  ["unturned", probe(
    "Pin the quest ID and current stage for each Steam account in the world.",
    "Meet a repeatable condition and abandon the quest. Require an actual turn-in before awarding credit.")],
  ["valheim", probe(
    "Record the world and boss milestone before the summon. Identify the Vikings participating in the fight.",
    "Join another group’s cleared world. A global boss flag alone cannot credit the newcomers.")],
  ["veloren", probe(
    "Record the encounter, character IDs and accounts for each participant before combat.",
    "Despawn the target and repeat with a real defeat. Verify damage credit belongs to players in that encounter.")],
  ["vintage-story", probe(
    "Identify the world, milestone and participating player IDs before the transition.",
    "Reload the completed world. Check that rejoining cannot award the same milestone a second time.")],
  ["arma-cold-war-assault-remastered", probe(
    "Record the base mission file, difficulty and each occupied human role before the briefing ends.",
    "Restart that mission at the last objective. Check that returning to role selection does not count as a clear.")],
  ["alien-swarm", probe(
    "Record the mission and map the Steam account of each commander to the marines they control.",
    "Switch marines after a death, then restart the mission. A bot takeover must not add a second player.", "alien-swarm-reactive-drop")],
  ["assaultcube", probe(
    "Save the CTF map, team and account behind every client number when play begins.",
    "Reconnect a different player into an old number. Require the last flag totals before map rotation.")],
  ["barotrauma", probe(
    "Pin the campaign save, departure outpost and destination. Track the players separately from the submarine crew.",
    "Abandon a voyage and retry from port. Only arrival on the chosen voyage can advance it.")],
  ["battlefield-1942-anthology", probe(
    "Enable round event logging in the test room. Keep the map, team assignments and starting tickets.",
    "Compare a timed finish with a ticket loss. Reject a log ending in a map change without final tickets.")],
  ["bombsquad", probe(
    "Record the session teams and the account behind each local player slot before the first game.",
    "End with a top-score tie and one departure. A missing score must stay separate from a zero.")],
  ["core-keeper", probe(
    "Record the world identifier, existing boss progress and characters entering the encounter.",
    "Join after the boss is gone and reload the same world. Neither action establishes participation.")],
  ["counter-strike-2", probe(
    "Start the server demo before warmup ends. Pin Steam IDs to teams independently of their initial sides.",
    "Check a halftime switch and an incomplete demo. Only the closed match can decide the winner, including overtime.")],
  ["deus-ex-goty-edition", probe(
    "Pin the HX mission and its current objective flags. Record the clients entering the mission.",
    "Travel to the next level without finishing the objective. Require the objective transition before travel.", "hx-coop")],
  ["earth-2140-trilogy", probe(
    "Record the OpenE2140 scenario, faction slots, human controllers and alliances before the first order.",
    "Surrender one allied faction while another fights on. Check for a final alliance result.", "opene2140")],
  ["fistful-of-frags", probe(
    "Use two-team elimination. Bind Steam accounts to teams and keep the round counter through side changes.",
    "Change the map after a round win. A single round must not settle the match.")],
  ["flightgear", probe(
    "Reserve a course, gate order and clock. Bind a pilot account to each observed call sign.",
    "Reconnect with the same call sign after missing a gate. Arrival alone cannot establish a valid lap.")],
  ["hedgewars", probe(
    "Pin the scheme, map seed, clan colors and the player controlling each team before accepting turns.",
    "Compare a completed game with a desync. Check that independent clients agree on the final standings.")],
  ["hurry-curry", probe(
    "Pin the restaurant and shift. Bind the cooks present at opening to their accounts.",
    "Disconnect before closing and retry the same restaurant. Do not merge orders across shifts.")],
  ["necesse", probe(
    "Pin the world, encounter and boss identity and record the participating player accounts.",
    "Reload the world and fight the same boss again. Check that separate encounters have distinct identifiers.")],
  ["openspades", probe(
    "Use a piqueserver CTF match. Record the capture limit and the players on each side.",
    "Switch a player to spectator before the winning capture. Verify the final team and exclude spectator time.")],
  ["openttd", probe(
    "Use an active GameScript goal. Record that it is valid and incomplete and link each builder to a company.",
    "Change company or delete the goal before completion. Check validity again before reading its completion flag.")],
  ["re-volt-rvgl", probe(
    "Save the race grid, track variant and lap target. Associate every name in the race export with a party seat.",
    "Disconnect a driver and reuse their display name. Do not assign a finishing time by name alone.", "rvgl-online")],
  ["rollercoaster-tycoon", probe(
    "Use a fresh scenario with an incomplete objective. Record park identity and builder permissions before starting.",
    "Reload an already completed park with a spectator connected. It must award no new credit.", "openrct2")],
  ["soldier-of-fortune-platinum-edition", probe(
    "Pin the openMERC rules, map and player slots. Retain the score block before clients travel.",
    "Rotate the map early with a player in the lead. Require a real end event and the closing roster.", "openmerc")],
  ["terraria", probe(
    "Record the world, boss instance and participating accounts through an approved server event source.",
    "Despawn the boss and load a previously cleared world. Neither event proves a new kill.")],
  ["morrowind", probe(
    "Record the TES3MP world and journal index for each participating account before accepting the quest.",
    "Reconnect after another player advances a shared journal. Check personal eligibility before counting that change.", "tes3mp", null)],
  ["triplea", probe(
    "Pin the map version and victory rule. Link each human to all their powers and record AI assignments.",
    "Use a human controlling two powers and a bot ally. Score the winning alliance once per eligible human.")],
  ["ysoccer", probe(
    "Pin the fixture, both connections and the competition rules for extra time and penalties.",
    "Check a draw and a shootout separately. A level score at full time need not be the final result.")],
  ["battlefield-1943", { client:"reborn", host:"reborn", build:"0.4.8.14" }],
  ["teeworlds", { client:"official", host:null, build:"0.7.5" }],
  ["goldeneye-source", { client:"official", host:null, build:"5.0.6" }],
  ["no-more-room-in-hell", { client:"official", host:null, build:"1.1.5.0" }],
  ...["counter-strike-source","freeciv","hypersomnia","red-eclipse","sonic-robo-blast-2-kart",
    "star-wars-jedi-knight-ii","team-fortress-2","unreal-tournament"]
    .map((slug):[string,Target] => [slug,{client:"official",host:null}]),
]);

type Option = Pick<ServerOption, "slug"|"edition"|"version"|"ready"|"verified"|"archived"> &
  Partial<Pick<ServerOption, "reason"|"testLabel">>;

// File capture is possible on a permitted private host before PlayBound
// rentals are enabled. Do not treat a reader as a deployable machine recipe.
const privateCaptures = new Set(["dayz", "minecraft", "project-reality-bf2", "quake-iii-arena", "swat-4-gold-edition"]);
function privateTarget(slug: string): Target | undefined {
  if (slug==="unreal-tournament-2004") return probe(
    "Record one private stock UT2004 CTF map with stats logging enabled. Keep an independent list of human players.",
    "Disconnect a player or stop the server before the last capture. Exclude conversions and UT 469 logs.");
  if (!privateCaptures.has(slug)) return;
  const editions = capturePlan(slug)?.editions;
  if (editions?.length !== 1) return;
  const [client] = editions;
  return { client, host: client === "official" ? null : client };
}

export function campaignHostProbe(slug: string, options: readonly Option[], stale: boolean) {
  const target = hostTargets.get(slug) ?? privateTarget(slug);
  if (!target || scoringPath(slug).kind === "automatic") return;
  const rows = options.filter(row => row.slug === slug && row.edition === target.host);
  const row = stale || rows.length !== 1 ? undefined : rows[0];
  const version = row?.version?.trim() || undefined;
  const status = stale ? "Refresh the server inventory"
    : !row ? "Check the server edition"
    : !row.ready ? "Resolve the server installation"
    : !row.verified ? "Run the startup check"
    : target.build && version !== target.build ? "Confirm the recorder build"
    : !version ? "Identify the running build"
    : "Startup verified";
  const blocker = row && (!row.ready || !row.verified) ? row.reason || row.testLabel : undefined;
  return { ...target, version, archived: row?.archived, status, ...(blocker && { blocker }) };
}

export type HostProbe = NonNullable<ReturnType<typeof campaignHostProbe>>;
