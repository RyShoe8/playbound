import { plans } from "./plans";
import { describe, expect, it } from "vitest";
import { isProfilePicture } from "@/lib/avatarUrl";
import { demoActions, demoLimit, demoReducer, demoSpots, startDemo, type DemoAction, type DemoParty } from "./partyDemo";
import { gameHolds, passFor, savings, partyRange, passQuestions, type PassGame } from "./passPlan";

const game = (holds: number): PassGame => ({ slug: "g" + holds, title: "G", genres: [], words: "g", holds });
const run = (state: DemoParty, ...actions: DemoAction[]) => actions.reduce(demoReducer, state);
const arriveAll = (state: DemoParty) => { while (state.invited.length) state = demoReducer(state, { type: "arrive" }); return state; };
const allReady = (state: DemoParty) => { for (const m of state.members) if (m.name !== "You") state = demoReducer(state, { type: "friendReady" }); return demoReducer(state, { type: "ready" }); };

describe("pass sizes", () => {
  it("picks the smallest pass that seats everyone", () => {
    expect([1, 4, 5, 8, 9, 12, 13, 16, 17].map(n => passFor(n))).toEqual([4, 4, 8, 8, 12, 12, 16, 16, null]);
    expect([4, 8, 9, 12, 13, 17, 24, 25].map(n => passFor(n, 8))).toEqual([0, 0, 4, 4, 8, 12, 16, null]);
    expect(plans.map(savings)).toEqual([0, 10, 20, 25]);
    expect(partyRange(4, 8)).toEqual({guaranteed: 4, maximum: 12});
    expect(partyRange(16, 8, 4)).toEqual({guaranteed: 4, maximum: 4});
  });
  it("doesn’t promise room in a game nobody has measured", () => {
    expect(gameHolds(null)).toBe(8);
    expect(gameHolds(32)).toBe(32);
  });
  it("explains community availability", () => {
    expect(passQuestions({ free: 8, boost: { enabled: true, seats: 4 }, exclusives: 0 })).toHaveLength(11);
  });
});

describe("practice party", () => {
  it("fills the available community slots, then further with a pass", () => {
    const party = startDemo(8, 8);
    expect(party.members.every((m) => isProfilePicture(m.image))).toBe(true);
    const free = arriveAll(run(party, { type: "pass", on: false }, { type: "invite", count: 50 }));
    expect(free.members).toHaveLength(8);
    expect(free.tried.grow).toBe(false);
    const full = arriveAll(run(free, { type: "pass", on: true }, { type: "invite", count: 50 }));
    expect(full.members).toHaveLength(16);
    expect(full.members.every((m) => isProfilePicture(m.image))).toBe(true);
    expect(full.tried.grow).toBe(true);
    const off = run(full, { type: "pass", on: false });
    expect(off.members).toHaveLength(16);
    expect(demoSpots(off)).toBe(0);
  });
  it("can fill the largest pass", () => {
    expect(arriveAll(run(startDemo(8, 16), { type: "invite", count: 50 })).members).toHaveLength(24);
    const busy = run(startDemo(8, 4), { type: "community", on: false });
    expect(demoLimit(busy)).toBe(4);
    expect(demoLimit(run(busy, {type:"pass", on:false}))).toBe(0);
  });
  it("respects what the game holds", () => {
    const party = run(startDemo(8, 8), { type: "pick", game: game(10) });
    expect(demoLimit(party)).toBe(10);
    const full = arriveAll(run(party, { type: "invite", count: 50 }));
    expect(run(full, { type: "pick", game: game(4) }).game?.holds).toBe(10);
  });
  it("starts only once everyone is ready", () => {
    let party = run(startDemo(8, 4), { type: "pick", game: game(12) }, { type: "ready" }, { type: "start" });
    expect(party.status).toBe("forming");
    party = run(allReady(run(party, { type: "ready" })), { type: "start" });
    expect(party.status).toBe("launching");
    party = run(party, { type: "live" });
    expect([party.status, party.tried.start, demoActions(party).ready.visible]).toEqual(["playing", true, false]);
    expect(run(party, { type: "again" }).members.some((m) => m.ready)).toBe(false);
  });
});
