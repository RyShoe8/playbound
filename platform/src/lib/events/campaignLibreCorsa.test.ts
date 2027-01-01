import { checkRecordingSample } from "./campaignReviewFixture";
import { describe, expect, it } from "vitest";
import { checkLibreCorsa } from "./campaignLibreCorsa";

function fixture() {
  const startedAfter = Date.UTC(2026, 0, 1);
  const roster = ["a", "b"].map(account => ({
    account, id: "id-" + account, side: "driver", team: account, bot: false,
  }));
  const b = { attempt: "a1", match: "r1", map: "spielberg", build: "abc1234",
    startedAfter, endedBy: startedAfter + 60000, roster };
  const grid = { attempt: b.attempt, raceId: b.match, entries: [
    { number: "7", account: "a" }, { number: "07", account: "b" },
  ] };
  const result = {
    format: "librecorsa-results/1", generatedAt: new Date(startedAfter + 40000).toISOString(),
    game: { build: b.build }, session: {
      type: "race", kind: "room", raceId: b.match, track: { id: b.map },
      official: true, final: true, laps: 3, minutes: null,
    },
    classification: ["07", "7"].map((number, i) => ({
      position: i + 1, driver: { name: "Player", number, ai: false },
      status: "finished", laps: 3, lapsDown: 0, timeS: 42 + i, penaltyS: 5,
    })),
    incidents: [],
  };
  return { b, grid, result };
}

describe("LibreCorsa offline review", () => {
  it("keeps leading zeroes, ignores display names and counts the penalty once", () => {
    const { b, grid, result } = fixture();
    expect(checkLibreCorsa(b, result, grid)).toEqual({
      matchedSeats: 2, laps: 3, firstCar: "07", hostVerified: false, finishTimeVerified: false,
    });
  });

  const invalid: Record<string, (data: ReturnType<typeof fixture>) => void> = {
    "another format": ({result}) => result.format += "0",
    "practice": ({result}) => result.session.type = "practice",
    "open race": ({result}) => result.session.kind = "open",
    "timed race": ({result}) => Object.assign(result.session, {minutes: 10}),
    "local timings": ({result}) => result.session.official = false,
    "provisional": ({result}) => result.session.final = false,
    "missing incidents": ({result}) => Reflect.deleteProperty(result, "incidents"),
    "wrong track": ({result}) => result.session.track.id = "other",
    "wrong race": ({result}) => result.session.raceId = "other",
    "wrong build": ({result}) => result.game.build = "other",
    "stale grid": ({grid}) => grid.attempt += "-old",
    "wrong grid": ({grid}) => grid.raceId += "-old",
    "unknown account": ({grid}) => grid.entries[0].account = "c",
    "duplicate account": ({grid}) => grid.entries[0].account = "b",
    "duplicate number": ({grid}) => grid.entries[0].number = "07",
    "duplicate identity": ({b}) => b.roster[0].id = b.roster[1].id,
    "bot": ({b}) => b.roster[0].bot = true,
    "late export": ({b}) => b.endedBy -= 30000,
    "impossible elapsed time": ({b}) => b.startedAfter += 20000,
    "incomplete roster": ({result}) => result.classification.pop(),
    "unknown car": ({result}) => result.classification[0].driver.number = "700",
    "repeated car": ({result}) => result.classification[0].driver.number = "7",
    "AI car": ({result}) => result.classification[0].driver.ai = true,
    "DNF": ({result}) => result.classification[0].status = "dnf",
    "disqualified": ({result}) => result.classification[1].status = "dq",
    "lapped": ({result}) => result.classification[1].lapsDown = 1,
    "missing lap": ({result}) => result.classification[1].laps--,
    "tied": ({result}) => result.classification[1].timeS = 42,
    "penalty longer than race": ({result}) => result.classification[0].penaltyS = 50,
    "reordered": ({result}) => result.classification.reverse(),
  };
  it.each(Object.keys(invalid))("rejects %s", name => {
    const data = fixture();
    invalid[name](data);
    expect(() => checkLibreCorsa(data.b, data.result, data.grid)).toThrow();
  });
});

it("checks native files through the offline review command", async () => {
  const {b,grid,result}=fixture();
  await checkRecordingSample("librecorsa",b,[result,grid],{matchedSeats:2,firstCar:"07",hostVerified:false});
});
