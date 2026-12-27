import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { automation, newRunner } from "./campaignAutomation";
import { campaignSummary } from "./campaign";
import { campaignChecklist, checklistIssue } from "./campaignChecklist";
import { libraryCampaigns, libraryPlan, playerSeat } from "./campaignLibrary";
import { scheduleMissions } from "./campaignMissions";
import { missions, previewCards } from "../../../public/library-owned/campaignSamples.mjs";
import { cardsModule } from "../../../scripts/campaign-cards.mjs";

const now = Date.parse("2026-05-02T12:00:00Z");
const people = [{ id: "p0", name: "Ann Ace" }, { id: "p1", name: "Skye" }];

it("keeps the shared card list up to date with the campaign file", () => {
  expect(readFileSync("public/library-owned/campaignLibraryCards.mjs", "utf8")).toBe(cardsModule());
});

it("every campaign has a checklist, and every library campaign has all it needs", () => {
  expect(missions.filter(m => m.library)).toHaveLength(32);
  for (const card of previewCards) {
    const list = campaignChecklist(card);
    expect(new Set(list.map(i => i.id)).size).toBe(list.length);
    for (const id of ["rights", "missions", "objectives", "story", "ending", "video", "stats", "results"]) expect(list.some(i => i.id === id), card.key + " " + id).toBe(true);
    expect(checklistIssue(list), card.key).toBe(card.previewOnly ? "Missing automatic result for every mission" : null);
  }
  const card = missions.find(m => m.library)!;
  expect(checklistIssue(campaignChecklist({ ...card, media: false }))).toBe("Missing poster and preview video");
});

it("gives Wesnoth players a name the game accepts", () => {
  expect(playerSeat("Ann Ace")).toBe("Ann-Ace");
  expect(playerSeat("Zoë!")).toBe("Zoe");
  expect(playerSeat("…")).toBe("Player");
  expect(playerSeat("x".repeat(40))).toHaveLength(20);
});

function room(key: string, crew = people) {
  const plan = libraryPlan(key)!;
  const doc = { campaign: scheduleMissions(plan.gameSlug, "event", "p0", crew, new Date(now), 1, key), runner: newRunner("party") };
  doc.campaign.chapters.forEach((ch, i) => { ch.startsAt = new Date(now - 1000 + i).toISOString(); });
  const table = {
    findOne: async () => structuredClone(doc),
    updateOne: async (q: Record<string, number>, change: { $set: typeof doc }) => {
      if (q["runner.seq"] !== doc.runner.seq || q["campaign.revision"] !== doc.campaign.revision) return { matchedCount: 0 };
      Object.assign(doc, structuredClone(change.$set));
      return { matchedCount: 1 };
    },
  } as unknown as Parameters<typeof automation>[0];
  const calls: Parameters<Parameters<typeof automation>[1]>[0][] = [];
  const state: { report: object | null } = { report: null };
  const host: Parameters<typeof automation>[1] = async o => {
    calls.push(o);
    return { host: "192.0.2.1", port: 15000, running: true, report: o.action === "progress" && state.report ? { attempt: o.attempt, map: o.map, seats: o.seats, build: o.build, ...state.report } : null };
  };
  return { doc, calls, state, plan, tick: (...a: Parameters<ReturnType<typeof automation>["tick"]>) => automation(table, host).tick(...a) };
}

it("keeps one Wesnoth room open from battle to battle and asks who won the last one", async () => {
  const { doc, calls, state, plan, tick } = room("wesnoth-lair-of-thugs");
  await tick("event", now, { id: "p0", ready: true });
  await tick("event", now, { id: "p1", ready: true });
  let t = now + 20000;
  const join = await tick("event", t, { id: "p0", join: true });
  expect(join.connect).toMatchObject({ gameSlug: "battle-for-wesnoth", campaign: plan.library.key, name: "Ann-Ace", addons: ["Lair_of_Thugs"] });
  expect(join.view?.how).toContain("Ann Ace creates the game");
  for (let i = 0; i < plan.maps.length - 1; i++) {
    state.report = { value: 1, seconds: 5, next: i + 1 };
    const view = (await tick("event", t += 20000, { id: "p0" })).view!;
    expect(doc.campaign.next).toBe(i + 1);
    expect(view.available).toBe(true);
    expect(doc.runner.mission!.order).toMatchObject({ map: plan.maps[i + 1], from: i + 1 });
  }
  expect(new Set(calls.map(c => c.attempt)).size).toBe(1);
  expect(calls.filter(c => c.action !== "progress").map(c => c.action)).toEqual(["start"]);
  expect(new Set(doc.campaign.chapters.map(ch => ch.attempts.at(-1))).size).toBe(plan.maps.length);
  state.report = null;
  await expect(tick("event", t += 20000, { id: "p0", finish: "won" })).rejects.toThrow("Finish the battle");
  state.report = { value: 0, ended: true, seconds: 9, next: 9 };
  expect((await tick("event", t += 70000, { id: "p1" })).view?.ask).toBe(doc.campaign.chapters.at(-1)!.name);
  const done = await tick("event", t += 1000, { id: "p1", finish: "won" });
  expect(done.done).toBe(true);
  expect(calls.at(-1)!.action).toBe("stop");
  const summary = campaignSummary(doc.campaign, "p0");
  expect(summary.ending).toContain(plan.library.ending[0]);
  expect(summary.standing).toBe(`${plan.maps.length} of ${plan.maps.length} objectives completed.`);
  expect(doc.campaign.chapters.at(-1)!.evidence!.objective!.name).toContain("confirmed by the crew");
});

it("stops for the night without touching the score, and waits for enough players", async () => {
  const { doc, state, tick } = room("wesnoth-lair-of-thugs");
  await tick("event", now, { id: "p0", ready: true });
  await tick("event", now, { id: "p1", ready: true });
  state.report = { value: 1, seconds: 99999, next: 1 };
  const stopped = await tick("event", now + 20000, { id: "p1", finish: "stop" });
  expect(stopped.view?.message).toContain("load your last save");
  expect(doc.runner.mission).toBeUndefined();
  expect(doc.campaign.next).toBe(0);
  expect(() => scheduleMissions("battle-for-wesnoth", "e", "p0", [], new Date(now), 1, "wesnoth-seafire-2")).toThrow();
  const four = room("wesnoth-seafire-2");
  await four.tick("event", now, { id: "p0", ready: true });
  const view = (await four.tick("event", now, { id: "p1", ready: true })).view!;
  expect(view.needs).toBe(4);
  expect(four.doc.runner.mission).toBeUndefined();
});

it("lets one player start Freedoom with a room password", async () => {
  const { doc, state, tick } = room("freedoom-phase-2", people.slice(0, 1));
  await tick("event", now, { id: "p0", ready: true });
  const { connect } = await tick("event", now + 20000, { id: "p0", join: true });
  expect(connect).toMatchObject({ campaign: "freedoom-phase-2", password: doc.runner.mission!.order.seats[0] });
  state.report = { value: 1, seconds: 10, next: 6 };
  await tick("event", now + 40000);
  expect(doc.campaign.chapters[0].evidence?.winner).toBe("Crew");
  expect(doc.runner.mission?.order.map).toBe(libraryCampaigns.find(c => c.key === "freedoom-phase-2")!.missions[1].map);
});
