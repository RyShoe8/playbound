import { expect, it } from "vitest";
import { estimateLatencyMs } from "../servers/latencyEstimate";
import {
  arrange, gameList, genreCounts, levelFor, machineCatalog, machineCheck, machineFit, machineFor, cloudSize, arenaMatch, serverMix, validMachine, missingAt, pingBetween, planQuery, planQuestions, readPlan, serversAtOnce, sizesFor,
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
  expect(questions.flat().join(" ")).toContain("Crew lets you bring up to 4 more friends");
  expect(planQuestions("arena", {data, boost: { enabled: false, seats: 4 }}).flat().join(" ")).not.toContain("Crew");
  expect(questions[1][1]).toContain("30 minutes");
  expect(questions[1][1]).toContain("openra");
  expect(planQuestions("forge", { data, boost: null, name: "Forge" })[0][1]).toContain("private pilot");
});

const machine = { os: "windows", cores: 4, ram: 8, disk: 60 };
const serverGames = {
  games: [
    ...data.games, game("factorio"), game("valheim"),
    game("battlefield-1943", { key: "reborn", edition: "reborn" }),
    game("palworld"),
  ],
  plans: [],
};

it("requires a real Forge machine and scopes connected hosts to the exact editions they report", () => {
  expect(validMachine(machine)).toBe(true);
  for (const bad of [{ os: "" }, { os: "macos" }, { cores: 0 }, { ram: Infinity }, { disk: -1 }])
    expect(validMachine({ ...machine, ...bad })).toBe(false);
  const win = machineCatalog(serverGames, machine);
  expect(win.entries.get("factorio:base")?.state).toBe("system");
  expect(win.entries.get("rust:base")?.pkg?.files).toBe(true);
  expect(machineCatalog(serverGames, { ...machine, games: ["openra:ra2"] }).list)
    .toMatchObject([{ slug: "openra", choices: [{ key: "openra:ra2" }] }]);
  const linux = machineCatalog(serverGames, { ...machine, os: "ubuntu" });
  expect(linux.entries.get("factorio:base")?.state).toBe("unknown");
  expect(linux.entries.get("rust:base")?.pkg?.files).toBe(false);
});

const room = (key: string, players: number, count = 1) => ({ key, players, count });

it("recommends a machine from the known need or the Arena room, whichever is bigger", () => {
  const { entries, list } = machineCatalog(serverGames, { os: "ubuntu" });
  expect(list.map((g) => [g.slug, g.support])).toContainEqual(["factorio", "pro"]);
  const mix = serverMix(entries, [room("factorio:base", 8), room("openra:base", 8)], { os: "ubuntu" });
  const together = machineFor(serverGames, mix.checks, "ubuntu")!;
  const alone = machineFor(serverGames, mix.checks, "ubuntu", false)!;
  expect(together.ram).toBeGreaterThan(alone.ram);
  expect(together.disk).toBe(alone.disk);
  expect(machineFor(serverGames, mix.checks, "windows")!.ram).toBe(together.ram + 3);
  expect(machineFor(serverGames, [], "ubuntu")).toBeNull();
});
it("grades a machine against the recommendation and the known minimum", () => {
  const need = { cores: 4, ram: 9, disk: 20 };
  const least = { cores: 2, ram: 4, disk: 12 };
  expect(machineFit(need, least, { cores: 8, ram: 16 }).grade).toBe("good");
  expect(machineFit(need, least, { cores: 8, ram: 6 }).grade).toBe("tight");
  expect(machineFit(need, least, { cores: 1, ram: 6 }).grade).toBe("short");
});
it("picks the smallest Lightsail server that fits and says when none does", () => {
  expect(cloudSize({ cores: 1, ram: 3, disk: 10 })).toMatchObject({ ram: 4, usd: 24 });
  expect(cloudSize({ cores: 4, ram: 5, disk: 10 })).toMatchObject({ ram: 16, usd: 84 });
  expect(cloudSize({ cores: 40, ram: 5, disk: 10 })).toBeNull();
});
it("only compares with Arena when Arena runs every game", () => {
  expect(arenaMatch(data, ["openra:base"], 8)).toEqual({ tier: "basic", slots: 12, price: 2400 });
  expect(arenaMatch(data, ["openra:base", "wolfet:base"], 8)).toBeNull();
});

it("checks slots for each game, including Windows limits and the Reborn exception", () => {
  const { entries } = machineCatalog(serverGames, { ...machine, disk: 500 });
  const fits = (key: string, slots: number) => serverMix(entries, [room(key, slots)], machine).allowed;
  expect(fits("valheim:base", 11)).toBe(false);
  expect(fits("palworld:base", 9)).toBe(false);
  expect(fits("reborn", 24)).toBe(true);
  expect(fits("reborn", 25)).toBe(false);
  expect(fits("factorio:base", 4)).toBe(false);
});

it("totals independent room sizes, headroom and storage in either direction", () => {
  const metrics = (players: number) => ({ ubuntu: { cores: 1.6, ram: 3.2, disk: 60, players, upload: 1, ports: 1 } });
  const measured = { games: [
    game("openra", { sizing: metrics(8) }),
    game("battlefield-1943", { key: "reborn", edition: "reborn", sizing: metrics(16) }),
  ], plans: [] };
  const host = { os: "ubuntu", cores: 4, ram: 8, disk: 150 };
  const { entries } = machineCatalog(measured, host);
  const rows = [room("openra:base", 8), room("reborn", 16)];
  const report = serverMix(entries, rows, host);
  expect(report).toMatchObject({ rooms: 2, slots: 24, exact: true, required: { cores: 4, ram: 8, disk: 150 } });
  expect(serverMix(entries, rows, { ...host, ram: 7 }).allowed).toBe(false);
  expect(serverMix(entries, rows, { ...host, cores: 3 }).allowed).toBe(false);
  expect(serverMix(entries, rows, { ...host, ram: 4 }, false)).toMatchObject({
    allowed: true, rooms: 1, slots: 16, required: { cores: 2, ram: 4, disk: 150 },
  });
  expect(serverMix(entries, [room("openra:base", 8, 2)], host).slots).toBe(16);
  expect(serverMix(entries, [room("openra:base", 8, 11)], host).allowed).toBe(false);
  expect(serverMix(entries, [room("openra:base", 9)], host).exact).toBe(false);
});

it("checks OS-specific reviews, game minimums and total storage even for alternating rooms", () => {
  const windows = { cores: 2, ram: 4, disk: 20, players: 8, upload: 1, ports: 1 };
  const measured = { games: ["openra", "openarena"].map((slug) => game(slug, { sizing: { windows } })), plans: [] };
  const hw = { ...machine, disk: 40 };
  const keys = measured.games.map((g) => g.key);
  const { entries } = machineCatalog(measured, hw);
  const report = serverMix(entries, keys.map((key) => room(key, 8)), hw, false);
  expect(report.required).toEqual({ cores: 3, ram: 5, disk: 50 });
  expect(report.allowed).toBe(false);
  expect(serverMix(entries, [room(keys[0], 12)], hw).exact).toBe(false);
  expect(machineCatalog(measured, { ...hw, cores: 2 }).list).toEqual([]);
  expect(machineCatalog(serverGames, { ...hw, ram: 4 }).entries.get("rust:base")?.state).toBe("small");
  expect(machineCatalog(serverGames, { ...hw, disk: 10 }).entries.get("rust:base")?.state).toBe("small");
});

it("keeps Orbit on fresh Ubuntu packages, applies the Lightsail floor and flags incomplete sizing", () => {
  const cloud = { os: "ubuntu" };
  const { entries } = machineCatalog(serverGames, cloud, true);
  expect(entries.get("reborn")?.state).toBe("system");
  const review = serverMix(entries, [room("openra:base", 8), room("openra:ra2", 8)], cloud, true, true);
  expect(review.required.ram).toBe(4);
  expect(review.exact).toBe(false);
  expect(review.missing).toMatchObject([{ key: "openra:ra2" }]);
});
