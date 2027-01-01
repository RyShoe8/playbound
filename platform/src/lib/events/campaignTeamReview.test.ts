import { expect, it } from "vitest";
import { checkFreecivFinal, checkOutcastFinal } from "./campaignTeamReview.server";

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
