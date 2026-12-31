import { gzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { checkZeroKDuel } from "./campaignZeroK.server";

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

function replay(winner = 1, extra = "") {
  const head = Buffer.alloc(352);
  const script = Buffer.from(`[game]{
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
}`);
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

it("matches a duel by lobby ID despite reversed seats, spectators and misleading odds", () => {
  expect(checkZeroKDuel(expected, html, replay())).toMatchObject({
    reportedWinner:"crew1", matchedPlayers:2, accountsVerified:false, attemptVerified:false, finishTimeVerified:false,
  });
});

it.each([
  ["winning ally", html, replay(0)],
  ["bot in replay", html, replay(1, "[ai0]{}")],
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
