import { expect, it, vi } from "vitest";
import { isModdbArchiveSource, resolveModdbArchiveSource } from "./moddbArchiveSource";
const page = "https://www.moddb.com/games/example/downloads/windows";
function responses(filename = "game.zip", location = "https://cdn.dbolical.com/game.zip?e=9999999999") {
  return vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(`<h5>Filename</h5><span class="summary">${filename}</span><a href="/downloads/start/123">Go</a>`))
    .mockResolvedValueOnce(new Response('<a href="/downloads/mirror/123/1/abc123">Go</a>'))
    .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location } }));
}
it("refreshes the exact file through its permanent page", async () => {
  const fetcher = responses();
  expect(await resolveModdbArchiveSource(page, "game.zip", fetcher)).toBe("https://cdn.dbolical.com/game.zip?e=9999999999");
  expect(fetcher).toHaveBeenCalledTimes(3);
});
it("refuses another version's filename", async () => {
  const fetcher = responses("different.zip");
  await expect(resolveModdbArchiveSource(page, "game.zip", fetcher)).rejects.toThrow("no longer matches");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("surfaces source denial before queuing a transfer", async () => {
  await expect(resolveModdbArchiveSource(page, "game.zip", vi.fn().mockResolvedValue(new Response(null, { status: 403 })))).rejects.toThrow("HTTP 403");
});
it("refuses off-domain redirects and lookalike domains", async () => {
  expect(isModdbArchiveSource("https://moddb.com.evil.test/a")).toBe(false);
  await expect(resolveModdbArchiveSource(page, "game.zip", responses("game.zip", "https://evil.test/game.zip"))).rejects.toThrow("unexpected archive");
});
it("does not attempt to reuse an expired CDN URL as a file page", async () => {
  const fetcher = vi.fn<typeof fetch>();
  await expect(resolveModdbArchiveSource("https://cdn.dbolical.com/game.zip?e=1", "game.zip", fetcher)).rejects.toThrow("permanent ModDB");
  expect(fetcher).not.toHaveBeenCalled();
});
