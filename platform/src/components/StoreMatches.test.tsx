import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { StoreMatches } from "./StoreMatches";

afterEach(() => { vi.unstubAllGlobals(); });

it("only sends a title to Steam when the user requests it", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const html = renderToStaticMarkup(await StoreMatches({ query: "Dragon Age", requested: false }));
  expect(request).not.toHaveBeenCalled();
  expect(html).toContain("No matching game on PlayBound");
  expect(html).toContain("Search Steam");
});

it("renders an external title match without inventing a PlayBound game", async () => {
  const request = vi.fn().mockResolvedValue(Response.json({ items: [
    { id: 47810, name: "Dragon Age: Origins - Ultimate Edition" },
    { id: 1, name: "Other title" },
  ] }));
  vi.stubGlobal("fetch", request);
  const html = renderToStaticMarkup(await StoreMatches({ query: "Dragon Age", requested: true }));
  expect(request.mock.calls[0][0].searchParams.get("term")).toBe("Dragon Age");
  expect(html).toContain("Dragon Age: Origins");
  expect(html).toContain("https://store.steampowered.com/app/47810");
  expect(html).not.toContain("Other title");
  expect(html).not.toContain("/games/");
});

it("keeps a working search link when the storefront is unavailable", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
  const html = renderToStaticMarkup(await StoreMatches({ query: "Dragon Age", requested: true }));
  expect(html).toContain("https://store.steampowered.com/search/?term=Dragon%20Age");
});
