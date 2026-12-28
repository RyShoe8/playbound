import { afterEach, expect, it, vi } from "vitest";
import { searchMods } from "./modLibrary";
import { capabilities, operation, report } from "./registry";

afterEach(() => vi.unstubAllGlobals());

it("accepts mod changes only for a game with a mod library", () => {
  const add = { action: "add-mod", game: "luanti", room: 1, mod: "Jeija/mesecons" };
  expect(operation.safeParse(add).success).toBe(true);
  expect(operation.safeParse({ ...add, action: "remove-mod" }).success).toBe(true);
  for (const bad of [
    { ...add, game: "openarena" },
    { ...add, mod: undefined },
    { ...add, action: "start" },
    ...["mesecons", "../x", "a/../b", "a/b/c", "a/B", "a/b?x=1", "a/b\n"].map((mod) => ({ ...add, mod })),
  ])
    expect(operation.safeParse(bad).success).toBe(false);
});

it("accepts what a machine says about its mods", () => {
  const base = { online: false, map: null, players: null, bots: null, port: 30000, free: 1 };
  const mods = Array.from({ length: 40 }, (_, i) => ({
    id: "a".repeat(60) + "/" + "b".repeat(58) + (10 + i), title: "t".repeat(60), needed: true as const,
  }));
  expect(report.safeParse({ ...base, mods, installing: mods[0].id }).success).toBe(true);
  expect(report.safeParse({ ...base, mods: [], modError: "version" }).success).toBe(true);
  expect(report.safeParse({ ...base, mods: [], modError: "/etc/passwd" }).success).toBe(false);
  expect(capabilities.safeParse({ games: ["luanti"], rooms: 10, free: 1, modsV1: true }).success).toBe(true);
});

it("sends the library only the search words, and drops ids that a machine would refuse", async () => {
  const fetcher = vi.fn(async (...args: [URL]) => {
    void args;
    return Response.json([
      { author: "Jeija", name: "mesecons", title: "Mesecons", short_description: "Circuits", thumbnail: "x" },
      { author: "bad/../name", name: "x", title: "Bad" },
    ]);
  });
  vi.stubGlobal("fetch", fetcher);
  expect(await searchMods("circuits & wires")).toEqual([{ id: "Jeija/mesecons", title: "Mesecons", about: "Circuits" }]);
  const url = fetcher.mock.calls[0][0];
  expect(url.hostname).toBe("content.luanti.org");
  expect(url.searchParams.get("q")).toBe("circuits & wires");
});
