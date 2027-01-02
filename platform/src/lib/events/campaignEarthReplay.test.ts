import { expect, it } from "vitest";
import { inspectObservation } from "./campaignObservationReview";
import { hostTargets } from "./campaignHostProbe";
import { scoringPath } from "./campaignScoring";

const slug = "earth-2140-trilogy";
const run = (bytes: Uint8Array) => inspectObservation(slug, "opene2140", bytes);
const root = "Root:\n\tMod: e2140\n\tVersion: test\n\tMapUid: example\n";
function player(i: number, team: number, outcome: string) {
  return "Player@" + i + ":\n\tClientIndex: " + (i+3) + "\n\tName: Private\n\tTeam: " +
    team + "\n\tIsHuman: True\n\tIsBot: False\n\tOutcome: " + outcome + "\n";
}
const solo = root + player(0, 0, "Lost") + player(1, 0, "Won");
function fixture(s: string) {
  const text = Buffer.from(s);
  const header = Buffer.alloc(12), trailer = Buffer.alloc(8);
  header.writeInt32LE(-1, 0);
  header.writeInt32LE(1, 4);
  header.writeInt32LE(text.length, 8);
  trailer.writeInt32LE(text.length+4, 0);
  trailer.writeInt32LE(-2, 4);
  return Buffer.concat([Buffer.from("test"),header,text,trailer]);
}

it("handles a private OpenE2140 footer without treating it as a score", () => {
  expect(hostTargets.get(slug)?.client).toBe("opene2140");
  expect(scoringPath(slug).kind).toBe("none");
  expect(run(fixture(solo))).toEqual({
    game:slug, edition:"opene2140", stored:false, accountsVerified:false,
    mode:"anonymous observation", players:2, sides:2, won:1, lost:1
  });
  expect(() => inspectObservation(slug,"official",fixture(solo))).toThrow();
});

it("keeps an eliminated teammate separate from the surviving players", () => {
  const outcome = root + player(0, 1, "Lost") + player(1, 1, "Won") +
    player(2, 2, "Lost") + player(3, 1, "Won");
  expect(run(fixture(outcome))).toMatchObject({ players:4, sides:2, won:2, lost:2 });
});

it.each([
  solo.replace("e2140","ra"), solo.replace("Lost","Undefined"), solo.replace("Won","Lost"),
  solo.replace("Lost","Won"), solo.replace("Index: 3","Index: 4"), solo.replace("False","True"),
  solo.replace("Player@1", "Player@0"), solo.replace("Lost","Won\n\tOutcome: Lost"),
  solo.replaceAll("Team: 0","Team: 1"), solo + "MapGenerationArgs:\n", solo.replace("Version: test","Version:"),
])("rejects ambiguous, unrelated and incomplete metadata %#", recording => {
  expect(() => run(fixture(recording))).toThrow();
});

it("rejects corrupt markers, lengths and invalid encoding", () => {
  for (const offset of [4,8,12,16,-8,-4]) {
    const record = fixture(solo);
    record[offset < 0 ? record.length + offset : offset] ^= 0xff;
    expect(() => run(record)).toThrow();
  }
  expect(() => run(fixture(solo).subarray(0,-1))).toThrow();
});
