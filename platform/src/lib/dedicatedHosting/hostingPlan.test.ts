import { expect, it } from "vitest";
import { estimateLatencyMs } from "../servers/latencyEstimate";
import {
  arrange, gameList, genreCounts, levelFor, machineCheck, missingAt, pingBetween, planQuery, planQuestions, readPlan, serversAtOnce, sizesFor,
} from "./hostingPlan.js";
import type { PlannerData } from "./plannerData";

const game = (slug: string, extra = {}) => ({ key: slug + ":base", slug, title: slug, edition: "", name: "Base game", ...extra });
const data = {
  online: true,
  games: [
    game("openra", { genres: ["Strategy", "RTS"], uncapped: true, sample: { cores: 1, ram: 1, players: 16, count: 5, stale: false, date: "" } }),
    { ...game("openra"), key: "openra:ra2", edition: "ra2", name: "Red Alert 2", genres: ["Strategy"] },
    game("rust", { genres: ["Survival"] }),
    game("wolfet", { genres: ["Shooter"] }),
  ],
  plans: [
    { tier: "basic", region: "us", label: "US", packages: [{ slots: 4, price: 900 }, { slots: 12, price: 2400 }], sizes: { "openra:base": [2, 4, 8] } },
    { tier: "pro", region: "us", label: "US", packages: [{ slots: 4, price: 1300 }, { slots: 12, price: 3500 }], sizes: { "openra:base": [2, 4, 8], "openra:ra2": [2, 4], "rust:base": [10, 12] } },
  ],
} as unknown as PlannerData;

it("sets the level from the most demanding game", () => {
  expect(levelFor(data, [])).toBe("basic");
  expect(levelFor(data, ["openra:base"])).toBe("basic");
  expect(levelFor(data, ["openra:base", "rust:base"])).toBe("pro");
  expect(missingAt(data, "basic", ["openra:base", "rust:base"])).toEqual(["rust:base"]);
});
it("says which sizes a picked game is too big for", () => {
  expect(sizesFor(data, "pro", ["rust:base", "openra:base"])).toEqual([
    { slots: 4, price: 1300, needs: ["rust:base"] },
    { slots: 12, price: 3500, needs: [] },
  ]);
  expect([4, 8, 12, 32].map(serversAtOnce)).toEqual([1, 1, 2, 4]);
});
it("lists each game once, with its lowest level", () => {
  const list = gameList(data, "arena");
  expect(list.map((g) => [g.slug, g.support, g.choices.length])).toEqual([["openra", "basic", 2], ["rust", "pro", 1]]);
  expect(genreCounts(list)).toContainEqual(["Strategy", 1]);
  expect(arrange(list, { popular: ["rust"] })[0].games.map((g) => g.slug)).toEqual(["rust", "openra"]);
  expect(arrange(list, { sort: "genre" }).map((g) => g.name)).toEqual(["Strategy", "Survival"]);
  expect(arrange(list, { term: "red alert" })[0].games).toHaveLength(1);
  expect(arrange(list, { term: "zzz" })).toEqual([]);
});
it("estimates ping the way the server browser does", () => {
  expect(pingBetween({ lat: 40.7, lon: -74 }, { lat: 32.8, lon: -96.8 })).toBe(estimateLatencyMs(40.7, -74, 32.8, -96.8));
  expect(pingBetween(null, { lat: 1, lon: 1 })).toBeNull();
  expect(pingBetween({ lat: 1, lon: 1 }, { lat: null, lon: null })).toBeNull();
});
it("keeps a plan through sign-in and drops anything no longer sold", () => {
  const plan = { keys: ["rust:base", "openra:ra2"], tier: "pro", slots: 12, region: "us" };
  expect(readPlan(data, planQuery(plan))).toEqual(plan);
  expect(readPlan(data, "games=gone:base&tier=gold&slots=99&region=mars")).toEqual({ keys: [], tier: "", slots: 0, region: "" });
});
it("checks games against a machine without guessing", () => {
  const states = (hw: { cores: number; ram: number; os: string }) => machineCheck(data, ["openra:base", "openra:ra2"], 8, hw).map((c) => c.state);
  expect(states({ cores: 4, ram: 8, os: "ubuntu" })[0]).toBe("yes");
  expect(states({ cores: 1, ram: 8, os: "ubuntu" })[0]).toBe("small");
  expect(states({ cores: 0, ram: 0, os: "ubuntu" })[0]).toBe("unknown");
});
it("answers ten Arena questions and names the games that don't stay on", () => {
  const questions = planQuestions("arena", { data, boost: { enabled: true, seats: 4 } });
  expect(questions).toHaveLength(10);
  expect(questions[1][1]).toContain("30 minutes");
  expect(questions[1][1]).toContain("openra");
  expect(planQuestions("forge", { data, boost: null, name: "Forge" })[0][1]).toContain("private pilot");
});
