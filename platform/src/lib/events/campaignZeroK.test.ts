import { checkRecordingSample } from "./campaignReviewFixture";
import { gzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { checkZeroKDuel } from "./campaignZeroK.server";
import { checkBarDuel } from "./campaignBar.server";

const expected = {
  match:"219", attempt:"first", build:"Zero-K v1", map:"Tiny 2",
  startedAfter:Date.UTC(2026, 11, 31), endedBy:Date.UTC(2026, 11, 31, 0, 5),
  roster:["12","34"].map((account, i) => ({account, id:"p"+i, team:"crew"+i, side:String(i), bot:false})),
};
const html = Object.entries({
  "Battle ID":"219", "Game version":"Zero-K v1", "Engine version":"105", Players:"2", Bots:"False",
  Mission:"False", Duration:"2 minutes",
}).map(([k,v]) => "<td>"+k+":</td><td>"+v+"</td>").join("") + `
<a href='/replays/2026-12-31_00-00-00-123_Tiny 2_105.sdfz'>Manual download</a>
<div class='fleft battle_loser'><span>Team 1 Lost</span><small>Chance of victory: 99%</small>
<a href='/Users/Detail/12'>player</a></div>
<div class='fleft battle_winner'><span>Team 2 Won!</span><a href='/Users/Detail/34'>player</a></div>
<div class="fleft battle_spec"><a href='/Users/Detail/56'>observer</a></div>`;

function replay(winner = 1, extra = "", bar = false) {
  const head = Buffer.alloc(352);
  const text = `[game]{
[team0]{
allyteam=0;
}
[team1]{
allyteam=1;
}
[player0]{
spectator=0;
lobbyid=34;
team=1;
}
[player1]{
spectator=0;
lobbyid=12;
team=0;
}
[player2]{
spectator=1;
lobbyid=56;
}
gametype=Zero-K v1;
mapname=Tiny 2;
${extra}
}`;
  const script = Buffer.from(bar
    ? text.replaceAll("lobbyid=", "accountid=").replace("Zero-K v1", "Beyond All Reason v1")
    : text);
  head.write("spring demofile");
  head.writeUInt32LE(5,16);
  head.writeUInt32LE(352,20);
  head.write("105",24);
  head[280] = 1;
  head.writeUInt32LE(expected.startedAfter / 1000,296);
  [script.length, 3, 130, 140, 3, 60, 20, 1, 4, 80, 15, 1]
    .forEach((n,i) => head.writeUInt32LE(n,304 + i * 4));
  return gzipSync(Buffer.concat([head,script,Buffer.from([1,2,3,winner]),Buffer.alloc(64)]));
}

const bar = { ...expected, match: "01" + "00".repeat(15), build: "Beyond All Reason v1" };
function report() {
  return {
    id: bar.match, preset: "duel", gameEndedNormally: true, hasBots: false, reported: false,
    gameVersion: bar.build, engineVersion: "105", Map: { scriptName: bar.map },
    startTime: new Date(bar.startedAfter).toISOString(), durationMs: 130000, fullDurationMs: 140000,
    spadsSettings: { forcestarted: "0" },
    Spectators: [{ userId: 56, playerId: 2, demoId: bar.match }],
    AllyTeams: [1, 0].map(i => ({
      id: 40 + i, allyTeamId: i, demoId: bar.match, winningTeam: i === 1,
      AIs: [], Players: [{ userId: i ? 34 : 12, playerId: 1 - i, teamId: i, allyTeamId: 40 + i, handicap: 0 }],
    })),
  };
}

it("matches BAR account IDs across reversed seats and excludes spectators", () => {
  const file = replay(1, "", true);
  expect(checkBarDuel(bar, report(), file)).toMatchObject({
    reportedWinner: "crew1", matchedPlayers: 2, accountsVerified: false, attemptVerified: false,
  });
  expect(() => checkBarDuel(bar, report(), replay())).toThrow();
  expect(() => checkZeroKDuel(expected, html, file)).toThrow();
});

it("rejects mismatched, disputed and unfinished BAR duels", () => {
  const file = replay(1, "", true);
  for (const change of [
    { hasBots: true }, { gameEndedNormally: false }, { reported: true }, { preset: "team" },
    { id: "ab".repeat(16) }, { fullDurationMs: 130000 }, { engineVersion: "106" },
    { gameVersion: "Beyond All Reason v2" }, { Map: { scriptName: "Other" } },
    { Spectators: [{ userId: 12, playerId: 3, demoId: bar.match }] },
  ]) expect(() => checkBarDuel(bar, { ...report(), ...change }, file)).toThrow();
  for (const key of ["userId","playerId","teamId","allyTeamId","handicap"] as const) {
    const mismatch = report();
    mismatch.AllyTeams[0].Players[0][key]++;
    expect(() => checkBarDuel(bar, mismatch, file)).toThrow();
  }
  expect(() => checkBarDuel(bar, report(), replay(0, "", true))).toThrow();
  expect(() => checkBarDuel({ ...bar, startedAfter: bar.startedAfter + 1 }, report(), file)).toThrow();
});

it("matches a duel by lobby ID despite reversed seats, spectators and misleading odds", () => {
  expect(checkZeroKDuel(expected, html, replay())).toMatchObject({
    reportedWinner:"crew1", matchedPlayers:2, accountsVerified:false, attemptVerified:false, finishTimeVerified:false,
  });
});

it.each([
  ["winning ally", html, replay(0)],
  ["bot in replay", html, replay(1, "[ai0]{}")],
  ["spectator occupying a player slot", html, replay(1, "[player0]{spectator=1;}")],
  ["slot outside the player table", html, replay(1, "[player3]{spectator=1;}")],
  ["bot in listing", html.replace("False","True"), replay()],
  ["player substitution", html.replace("/12","/56"), replay()],
  ["another replay", html.replace("00-00-00","00-00-01"), replay()],
  ["wrong battle", html.replace("219","218"), replay()],
  ["zero duration", html.replace("2 minutes","0 seconds"), replay()],
  ["hidden outcome", html.replace("Won!",""), replay()],
  ["truncated data", html, replay().subarray(0,32)],
] as const)("rejects %s", (_, page, file) => {
  expect(() => checkZeroKDuel(expected, page, file)).toThrow();
});

it("checks the expected build, map, roster and full time window", () => {
  for (const change of [{map:"Big"}, {build:"v2"}, {startedAfter:expected.startedAfter+1},
    {endedBy:expected.startedAfter+60000}, {roster:[expected.roster[0],expected.roster[0]]},
    {roster:expected.roster.map(p => ({...p, bot:true}))}]) {
    expect(() => checkZeroKDuel({...expected,...change},html,replay())).toThrow();
  }
});

it("checks native files through the offline review command", async () => {
  await checkRecordingSample("zero-k",expected,[html,replay()],{matchedPlayers:2});
  await checkRecordingSample("beyond-all-reason",bar,[report(),replay(1,"",true)],{reportedWinner:"crew1"});
});
