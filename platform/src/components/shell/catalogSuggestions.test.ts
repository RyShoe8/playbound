import { afterEach, expect, it, vi } from "vitest";
import { loadSuggestions } from "./catalogSuggestions";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("shares an in-flight load, reuses typed results, and replaces the entire cache on refresh", async () => {
  vi.useFakeTimers();
  const rows = Array.from({ length: 10 }, (_, i) => ({
    slug: "game-" + i, title: "Dragon Flight " + i, genre: "RPG", searchTerms: "Flying",
  }));
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(rows))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal("fetch", fetch);
  const [search, other] = await Promise.all([loadSuggestions(), loadSuggestions()]);
  expect(search).toBe(other);
  const hits = search("dra");
  expect(hits).toHaveLength(6);
  expect(hits[0]).toEqual({ slug: "game-0", title: "Dragon Flight 0", genre: "RPG" });
  for (const query of ["drag", "drago", "dragon", "dragon fl", "dragon fli"]) search(query);
  expect(search(" DRA ")).toBe(hits);
  expect(await loadSuggestions()).toBe(search);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith("/api/search/index", { credentials: "omit" });
  for (let i = 0; i < 64; i++) search("miss " + i);
  expect(search("dra")).not.toBe(hits);

  vi.advanceTimersByTime(60_001);
  await expect(loadSuggestions()).rejects.toThrow("Catalog unavailable");
  expect((await loadSuggestions())("dra")).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(3);
});
