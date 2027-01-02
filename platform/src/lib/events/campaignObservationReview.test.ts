import { describe, expect, it } from "vitest";
import { inspectObservation } from "./campaignObservationReview";
import { observationPlans } from "./campaignObservations";
import { hostTargets } from "./campaignHostProbe";
import { scoringPath } from "./campaignScoring";

const park = (status: string) => 'PB_PARK_REVIEW ' + JSON.stringify({
  outcome: status, connectedGuests: 2, accountsVerified: false
});
const ctf = "PB_CTF_REVIEW " + JSON.stringify({
  mode: "ctf", score: [1, 2], limit: 2, winningTeam: 2, seats: [1, 1], accountsVerified: false,
});
const begin = "PB_SOURCE_REVIEW begin map=test connected=2 time=100";
const swarm = begin + "\r\nPB_SOURCE_REVIEW mission_success map=test connected=2 time=140";
const fof = [
  begin,
  "PB_SOURCE_REVIEW round=1 LScr=1 OScr=0 LRnd=1 TWinner=2 time=110",
  "PB_SOURCE_REVIEW round=2 LScr=1 OScr=1 LRnd=2 TWinner=3 time=120",
  "PB_SOURCE_REVIEW game_end map=test rounds=2 connected=2 time=120",
].join("\n");

describe("observer logs are private checks only", () => {
  it.each([
    ["rollercoaster-tycoon", "openrct2", park("completed")],
    ["openspades", "official", ctf],
    ["alien-swarm", "alien-swarm-reactive-drop", swarm],
    ["fistful-of-frags", "official", fof],
  ])("respects the exact %s host and client without creating evidence", (game, edition, text) => {
    expect(observationPlans.get(game)?.edition).toBe(edition);
    expect(hostTargets.get(game)?.client).toBe(edition);
    expect(scoringPath(game).kind).toBe("none");
    expect(inspectObservation(game, edition, text)).toMatchObject({
      game, edition, accountsVerified: false, stored: false
    });
    expect(() => inspectObservation(game, "other", text)).toThrow();
    expect(() => inspectObservation(game, edition, text + "\n" + text)).toThrow();
    expect(() => inspectObservation(game, edition, "chat " + text)).toThrow();
  });

  it("retains mission and scenario failures", () => {
    expect(inspectObservation("rollercoaster-tycoon", "openrct2", park("failed"))).toMatchObject({ outcome:"failed" });
    expect(inspectObservation("alien-swarm", "alien-swarm-reactive-drop", swarm.replace("success", "failed")))
      .toMatchObject({ event:"mission_failed", seconds:40 });
    expect(() => inspectObservation("rollercoaster-tycoon", "openrct2", park("inProgress"))).toThrow();
    expect(() => inspectObservation("rollercoaster-tycoon", "openrct2", park("failed").replace("false", "true"))).toThrow();
  });

  it("requires exactly one CTF team to reach the stated limit", () => {
    for (const score of ["0,1", "2,1", "2,2", "1,3"]) {
      expect(() => inspectObservation("openspades", "official", ctf.replace("1,2",score))).toThrow();
    }
  });

  it("does not infer a final winner from the last Fistful round", () => {
    const info = inspectObservation("fistful-of-frags", "official", fof);
    expect(info).toMatchObject({ event:"game_end", rounds:[{ winner:2 }, { winner:3 }] });
    expect(info).not.toHaveProperty("winner");
  });

  it.each([
    fof.replace("round=2", "round=1"), fof.replace("time=120", "time=109"),
    fof.replace("rounds=2", "rounds=3"), fof.replace("begin map=test", "begin map=other"),
    fof.replace("connected=2", "connected=4"), fof.split("\n").slice(0, -1).join("\n"),
    fof.replace("game_end", "discarded"), swarm,
  ])("rejects partial, changed or mismatched Source sessions %#", text => {
    expect(() => inspectObservation("fistful-of-frags", "official", text)).toThrow();
  });
});
