import { expect, it } from "vitest";
import builds from "../selfHosted/machineBuilds.json";
import { change, publicSizing, type Review } from "./sizingReview";
import { placeWorkloads, estimate, agentMix, agentCompatibility } from "./planner";
const metrics = { cores: 1, ram: 2, disk: 20, upload: 4, ports: 2, players: 4 };
const r: Review = {
  metrics,
  os: "windows",
  key: "a",
  date: "2026-12-10T00:00:00Z",
  reason: "Internal source",
  by: "admin",
  version: "1",
  baseline: 1,
  revision: null,
};
const profile = { sizingReviews: [r], serverVersion: "1" };
const now = Date.parse(r.date);
it("publishes only fresh sizing evidence for the correct version and baseline", () => {
  expect(publicSizing(profile, now)).toEqual({
    windows: { ...metrics, date: "2026-12-10" },
  });
  for (const p of [
    { serverVersion: "2" },
    { baselineVersion: 2 },
    { sizingReviews: [{ ...r, metrics: null }, r] },
  ])
    expect(publicSizing({ ...profile, ...p }, now)).toEqual({});
  expect(publicSizing(profile, now + 91 * 86400000)).toEqual({});
  expect(
    change.safeParse({
      key: "a",
      os: "windows",
      reason: "testing",
      version: null,
      baseline: 1,
      revision: null,
      metrics: { ...metrics, ports: -1 },
    }).success,
  ).toBe(false);
});
it("checks a whole deployment against one host without freeing disk for stopped games", () => {
  const data = {
    games: [{ key: "a", sizing: publicSizing(profile, now) }],
    plans: [],
  };
  const row = { key: "a", count: 1, players: 4 };
  const hw = {
    os: "windows",
    cores: 8,
    ram: 32,
    disk: 40,
    upload: 40,
    ports: 20,
  };
  expect(estimate(data, [row, row], false, hw)?.hardware?.fits).toEqual({
    copies: 0,
    limit: "disk",
  });
  expect(
    estimate(data, [row], true, { ...hw, ports: 1 })?.hardware?.fits,
  ).toEqual({ copies: 0, limit: "ports" });
  expect(
    estimate(data, [row], true, { ...hw, upload: 2 })?.hardware?.fits,
  ).toEqual({ copies: 0, limit: "upload" });
  expect(
    estimate(data, [row], true, { ...hw, os: "ubuntu" })?.hardware,
  ).toBeUndefined();
  expect(
    estimate(data, [{ ...row, players: 5 }], true, hw)?.hardware?.fits,
  ).toBeNull();
});

it("separates installed games and room limits from hardware fit", () => {
  const data = {
    games: [
      { key: "a", slug: "openarena" },
      { key: "t", slug: "teeworlds" },
      { key: "l", slug: "luanti" },
      { key: "f", slug: "freeciv" },
      { key: "e", slug: "openarena", edition: "custom" },
    ],
  };
  const row = { key: "a", count: 1, players: 8 },
    win = { os: "windows" },
    ubuntu = { os: "ubuntu" };
  const world = { ...row, key: "l" };
  expect(agentMix(data, [world], win, true)).toBe(1);
  expect(agentMix(data, [world], { ...win, games: ["openarena"] }, true)).toBe(0);
  expect(agentMix(data, [{ ...row, key: "f" }], win, true)).toBe(1);
  expect(agentMix(data, [world], ubuntu, true)).toBe(10);
  expect(agentMix(data, [world], { ...ubuntu, games: ["openarena"] }, true)).toBe(0);
  expect(agentMix(data, [row, row], win, true)).toBe(0);
  expect(agentMix(data, [row, row], win, false)).toBe(1);
  expect(agentMix(data, [row, { ...row, key: "t" }], ubuntu, true)).toBe(10);
  expect(agentMix(data, [row, { ...row, key: "t" }], win, true)).toBe(1);
  expect(agentMix(data, [{ ...row, key: "t" }], { ...win, games: ["openarena"] }, true)).toBe(0);
  expect(agentMix(data, [{ ...row, key: "e" }], ubuntu, true)).toBe(0);
  expect(agentMix(data, [{ ...row, players: 17 }], ubuntu, true)).toBe(0);
  expect(agentMix(data, [row], { ...ubuntu, rooms: 2 }, true)).toBe(2);
});
it("keeps worlds intact and reuses resources only when switching games", () => {
  const data = { games: [{ key: "a", sizing: publicSizing(profile, now) }] };
  const row = { key: "a", players: 4, count: 1 };
  const host = {
    os: "windows",
    cores: 2,
    ram: 4,
    disk: 55,
    upload: 10,
    ports: 3,
  };
  expect(placeWorkloads(data, [row, row], [host, host])).toMatchObject({
    matched: true,
    assignments: [
      [1, 0],
      [0, 1],
    ],
    license: { machines: 3 },
  });
  expect(placeWorkloads(data, [row, row], [host], false)).toMatchObject({
    matched: true,
    license: { machines: 1 },
  });
  expect(
    placeWorkloads(data, [row, row], [{ ...host, disk: 30 }], false)?.matched,
  ).toBe(false);
  expect(
    placeWorkloads(
      data,
      [row],
      [
        { ...host, ram: 2 },
        { ...host, ram: 2 },
      ],
    )?.matched,
  ).toBe(false);
  expect(placeWorkloads(data, [row], [{ ...host, os: "ubuntu" }])).toBeNull();
});


it("shows the original Ubuntu files needed until the host confirms the import", () => {
  for (const [slug, edition, path] of [
    ["arma-cold-war-assault-remastered", "", "Remastered"],
    ["star-wars-jedi-knight-ii", "", "jedi-outcast/base"],
    ["medal-of-honor-allied-assault", "openmohaa", "openmohaa/main"],
  ]) {
    const selection = [{ key: slug, players: 6, count: 1 }];
    const data = { games: [{ key: slug, slug, edition }] };
    expect(agentCompatibility(data, selection, { os: "ubuntu" }, true).issues[0])
      .toContain("/opt/playbound-import/" + path);
    expect(agentCompatibility(data, selection, { os: "ubuntu", games: [slug] }, true))
      .toEqual({ limit: 1, issues: [] });
  }
});

it.each([
  ["aneurism-iv", "Steam ID"],
  ["factorio", "headless server"],
  ["arma-3", "233780"],
  ["counter-strike-2", "Steam game server token"],
  ["ark-survival-ascended", "16 GB"],
])("keeps %s off unqualified Windows hosts and explains the Ubuntu option", (slug, detail) => {
  const data = { games: [{ key: slug, slug }] };
  const room = [{key: slug, players: 6, count: 1}];
  const win = agentCompatibility(data, room, {os:"windows", games:[slug]}, true);
  expect(win.limit).toBe(0);
  expect(win.issues[0]).toContain("Ubuntu host");
  expect(win.issues[0]).toContain(detail);
  expect(agentCompatibility(data, room, {os:"ubuntu", games:[slug]}, true).limit).toBeGreaterThan(0);
});

it("names the game and the compatibility issue before suggesting more hardware", () => {
  const data = { games: [
    { key: "l", slug: "luanti" },
    { key: "s", slug: "supertuxkart" },
    { key: "f", slug: "freeciv" },
    { key: "factorio", slug: "factorio" },
    { key: "v", slug: "trackmania" },
    { key: "p", slug: "palworld" },
  ] };
  const row = { key: "l", players: 6, count: 1 };
  const win = { os: "windows" };
  const review = (key: string, players = 6) =>
    agentCompatibility(data, [{...row, key, players}], win, true);
  expect(review("l")).toEqual({limit: 1, issues: []});
  expect(review("s", 9).issues[0]).toContain("2–8 players");
  expect(review("f")).toEqual({limit: 1, issues: []});
  expect(review("factorio").issues[0]).toContain("Ubuntu");
  expect(agentCompatibility(data, [row, row], win, true).issues[0]).toContain("Luanti supports 1 room");
  expect(agentCompatibility(data, [row], {...win, games: ["openarena"]}, true).issues[0]).toContain("missing");
  expect(agentCompatibility(data, [{...row,key:"v"}], {os:"ubuntu"}, true)).toEqual({limit: 1, issues: []});
  expect(agentCompatibility(data, [{...row,key:"p"}], {os:"ubuntu"}, true)).toEqual({limit: 1, issues: []});
  expect(agentCompatibility(data, [{...row,key:"p"}], {os:"ubuntu", games:["openarena"]}, true).issues[0]).toContain("at least 8 GB");
  // Windows uses the server folder the owner imported, with its own player limit.
  expect(agentCompatibility(data, [{...row,key:"p"}], win, true).issues[0]).toContain(
    (builds.windowsImports as string[]).includes("palworld") ? "imported through Forge" : "newer signed Forge service",
  );
  expect(agentCompatibility(data, [{...row,key:"p"}], {...win, games:["palworld"]}, true)).toEqual({limit: 1, issues: []});
  expect(agentCompatibility(data, [{...row,key:"p",players:9}], {...win, games:["palworld"]}, true).issues[0]).toContain("1–8 players");
});
