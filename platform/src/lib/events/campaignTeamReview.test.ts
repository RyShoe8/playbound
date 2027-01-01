import { checkRecordingSample } from "./campaignReviewFixture";
import { expect, it } from "vitest";
import { checkFreecivFinal, checkOutcastFinal, checkQuake3Final, checkTeeworldsFinal } from "./campaignTeamReview.server";

function sample(teams: string[]) {
  const roster = teams.map((team, n) => ({
    id: "player" + n, team, side: team, account: "account" + n, bot: false,
  }));
  const info = { attempt: "test", match: "round", map: "ctf_yavin", build: "trial" };
  const b = { ...info, startedAfter: 500, endedBy: 302000, roster };
  const o = { ...info, started: 1000, ended: 301000, seats: roster.map(({account, team, bot}, slot) =>
    ({ account, team, bot, slot })) };
  return { b, o };
}

const { b, o } = sample(["red", "blue"]);

// Serialize a minimal server frame in the little-endian 0.7.5 wire layout.
function teeFrame({ state = 8, mode = 1, red = 2, blue = 3, flags = 0, side = 1, local = 0,
  elapsed = 15000, extra = [] as number[][] } = {}) {
  const rows = [
    [6 << 16, 333, state, elapsed], [7 << 16, red, blue], [14 << 16, mode, 0, 5, 0, 1],
    [11 << 16, flags, 50, 40], [(11 << 16) + 1, 0, 5, 40],
    [13 << 16, local, 0, ...Array(56).fill(0)], [(13 << 16) + 1, 0, side, ...Array(56).fill(0)],
    ...mode === 3 ? [[8 << 16, -1, -1, 0, 0]] : [], ...extra,
  ];
  const words: number[] = [];
  const offsets = rows.map(row => {
    const offset = words.length * 4;
    words.push(...row);
    return offset;
  });
  const data = [words.length * 4, rows.length, ...offsets, ...words];
  const bytes = Buffer.alloc(data.length * 4);
  data.forEach((word, i) => bytes.writeInt32LE(word, i * 4));
  return bytes;
}

const teeLog = "team_join player='0:Guest' team=0\nteam_join player='1:Guest' team=1";
const tees = { ...b, build: "0.7.5" };
const observed = { ...o, build: "0.7.5" };
it("compares server team totals, not individual scores or player names, for native Teeworlds", () => {
  const frame = teeFrame();
  const sliced = Buffer.concat([Buffer.alloc(3), frame]).subarray(3);
  expect(checkTeeworldsFinal(tees, observed, sliced, teeLog)).toMatchObject({
    gameMode: "TDM", reportedWinners: ["blue"], accountsVerified: false, attemptVerified: false, mapVerified: false,
  });
  expect(checkTeeworldsFinal(tees, observed, teeFrame({mode: 3, state: 10, red: 6}), teeLog))
    .toMatchObject({ gameMode: "CTF", reportedWinners: ["red"] });
});

it("rejects a switched roster, departures, the wrong build and a partial or malformed Teeworlds frame", () => {
  const frame = teeFrame();
  for (const log of [teeLog.split("\n")[0], teeLog + "\nleave player='0:Guest'", teeLog + "\n" + teeLog,
    teeLog.replace("team=1", "team=1->0"), teeLog.replace("1:Guest", "2:Guest")]) {
    expect(() => checkTeeworldsFinal(tees, observed, frame, log)).toThrow();
  }
  expect(() => checkTeeworldsFinal(b, o, frame, teeLog)).toThrow();
  expect(() => checkTeeworldsFinal(tees, { ...observed, match: "other" }, frame, teeLog)).toThrow();
  for (const data of [{state:4}, {state:0}, {mode:5}, {mode:0}, {side:0}, {side:-1}, {elapsed:3}, {blue:2},
    {flags:64}, {local:1}, {extra:[[(11 << 16) + 3,0,1,0]]}, {extra:[[7 << 16,4,3]]}]) {
    expect(() => checkTeeworldsFinal(tees, observed, teeFrame(data), teeLog)).toThrow();
  }
  const corrupted = Buffer.from(frame);
  corrupted.writeInt32LE(999999, 12);
  for (const bad of [Buffer.alloc(0), frame.subarray(4), frame.subarray(0, frame.length - 4), corrupted]) {
    expect(() => checkTeeworldsFinal(tees, observed, bad, teeLog)).toThrow();
  }
});
const log = String.raw`  0:00 InitGame: \mapname\ctf_yavin\g_gametype\7
  0:01 ClientConnect: 0
  0:01 ClientUserinfoChanged: 0 n\Pilot\t\3\model\kyle
  0:02 ClientBegin: 0
  0:03 ClientUserinfoChanged: 0 n\Pilot\t\1\model\kyle
  0:04 ClientConnect: 1
  0:04 ClientUserinfoChanged: 1 n\Pilot\t\2\model\kyle
  0:05 ClientBegin: 1
  5:00 Exit: Capturelimit hit.
  5:00 red:2  blue:5
  5:00 score: 99  ping: 30  client: 0 Pilot
  5:00 score: 1  ping: 30  client: 1 Pilot`;

it("reads Outcast by client slot and team totals even with identical names", () => {
  expect(checkOutcastFinal(b, o, log)).toMatchObject({ reportedWinners:["blue"], accountsVerified:false });
  expect(checkOutcastFinal(b, o, log.replace("type\\7", "type\\5").replace("Capturelimit", "Kill limit")))
    .toMatchObject({reportedWinners:["blue"]});
});

it.each([
  ["substitution", log.replace("ClientBegin: 1", "ClientDisconnect: 1")],
  ["missing team", log.replace("t\\1", "t\\3")],
  ["bot", log.replace("t\\2", "t\\2\\skill\\4")],
  ["other map", log.replace("ctf_yavin","ctf_imperial")],
  ["other mode", log.replace("type\\7","type\\0")],
  ["mixed logs", log + "\n" + log],
  ["wrong clock", log.replace("0:04","0:01")],
  ["uncertain winner", log.replace("blue:5","blue:2")],
  ["other exit", log.replace("Capturelimit", "Kill limit")],
  ["missing score", log.slice(0,log.lastIndexOf("\n"))],
  ["duplicate slot", log.replace("client: 1", "client: 0")],
])("rejects an Outcast log with %s", (_, body) => {
  expect(() => checkOutcastFinal(b, o, body)).toThrow();
});

const q3 = log.replace("ctf_yavin", "q3ctf1").replace("g_gametype\\7", "gamename\\baseq3\\g_gametype\\4")
  .replaceAll("kyle", "sarge");
const qb = { ...b, map: "q3ctf1" }, qo = { ...o, map: "q3ctf1" };

it("reviews baseq3 team scores independently of personal frags and display names", () => {
  expect(checkQuake3Final(qb, qo, q3)).toMatchObject({
    reportedWinners: ["blue"], matchedPlayers: 2, accountsVerified: false,
    attemptVerified: false, finishTimeVerified: false,
  });
  const tdm = q3.replace("type\\4", "type\\3").replace("Capturelimit", "Fraglimit").replace("red:2", "red:6");
  expect(checkQuake3Final(qb, qo, tdm).reportedWinners).toEqual(["red"]);
  expect(checkQuake3Final(qb, qo, tdm.replace("Fraglimit", "Timelimit")).reportedWinners).toEqual(["red"]);
  expect(() => checkOutcastFinal(qb, qo, tdm)).toThrow();
});

it.each([
  q3.replace("baseq3", "cpma"), q3.replace("baseq3", "baseq3\\fs_game\\osp"),
  q3.replace("t\\1", "t\\1\\skill\\5"), q3.replace("type\\4", "type\\7"),
  q3.replace("Capturelimit", "Fraglimit"), q3.replace("red:2", "red:5"),
  q3.replace("ClientBegin: 1", "ClientConnect: 1"), q3.replace("client: 1", "client: 0"),
  q3.replace("t\\2", "t\\1"), q3.replace("ClientBegin: 1", "ClientDisconnect: 1"),
  q3.slice(0, q3.lastIndexOf("\n")), q3 + "\n" + q3,
])("rejects ambiguous, incomplete or modified baseq3 evidence %#", body => {
  expect(() => checkQuake3Final(qb, qo, body)).toThrow();
});

function final(wins: boolean[]) {
  return [{ player_num:wins.length, category_num:1, category_name:["Cities"] },
    ...wins.map((winner, player_id) => ({ player_id, category_num:1, category_score:[2], score:20-player_id, winner }))];
}

it("retains joint Freeciv winners even when another player has more points", () => {
  const game = sample(["one","two","two","three"]);
  expect(checkFreecivFinal(game.b, game.o, final([false,true,true,true]))).toMatchObject({
    reportedWinners: ["two","three"], matchedPlayers:4, attemptVerified:false,
  });
  expect(() => checkFreecivFinal(game.b, game.o, final([false,true,false,true]))).toThrow();
});

it("requires complete Freeciv categories, every nation once and a decisive outcome", () => {
  const [head, first, last] = final([false,true]);
  for (const broken of [final([true,true]), final([false,false]), [head,first], [head,first,first],
    [head,last,{ ...first, player_id:4 }], [head,first,{...last, winner:"false"}],
    [head,first,{...last, category_score:[]}], [{...head, player_num:3},first,last]]) {
    expect(() => checkFreecivFinal(b, o, broken)).toThrow();
  }
});

it("rejects observations outside the reserved match or with conflicting humans", () => {
  for (const change of [{ map:"other" },{ build:"other" },{ attempt:"second" },{ match:"old" },
    { started:100 },{ ended:500000 },{ seats:[o.seats[0],o.seats[0]] },
    ...[{bot:true},{account:"other"},{team:"blue"},{slot:1}].map(edit => ({
      seats:[{...o.seats[0],...edit},o.seats[1]],
    }))]) {
    expect(() => checkFreecivFinal(b, {...o,...change}, final([true,false]))).toThrow();
    expect(() => checkOutcastFinal(b, {...o,...change}, log)).toThrow();
  }
});

it("checks native files through the offline review command", async () => {
  await checkRecordingSample("freeciv",b,[o,final([false,true])],{reportedWinners:["blue"]});
  await checkRecordingSample("star-wars-jedi-knight-ii",b,[o,log],{reportedWinners:["blue"]});
  await checkRecordingSample("quake-iii-arena",qb,[qo,q3],{reportedWinners:["blue"]});
  await checkRecordingSample("teeworlds",tees,[observed,teeFrame(),teeLog],{gameMode:"TDM"});
});
