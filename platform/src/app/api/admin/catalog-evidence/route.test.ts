import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST, GET } from "./route";
import { transition, type Command } from "@/lib/publicFacts/evidence";

const mock = vi.hoisted(() => ({
  auth: vi.fn(), find: vi.fn(), update: vi.fn(), game: vi.fn(), invalidate: vi.fn(), path: vi.fn(),
}));
vi.mock("@/lib/requireAdmin", () => ({ requireAdminSession: mock.auth, requireAdminViewSession: mock.auth }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/CatalogEvidence", () => ({ default: {
  findById: () => ({ select: () => ({ lean: mock.find }) }), updateOne: mock.update,
} }));
vi.mock("@/lib/catalog", () => ({ getGame: mock.game }));
vi.mock("@/lib/editions", () => ({ listPublicEditionsForGame: async () => [] }));
vi.mock("@/lib/mods", () => ({ getMod: async () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: mock.path, revalidateTag: vi.fn() }));
vi.mock("@/lib/revalidateCatalog", () => ({ revalidateCatalog: mock.invalidate }));

const url = "https://example.org/api/admin/catalog-evidence";
const now = new Date("2026-05-05");
const scope = { game: "foo", target: "foo", entity: "game", topic: "fixes", platform: "All" } as const;
const draft: Command = { action: "submit", scope, revision: 0, input: {
  answer: "Check the setup menu.", limitations: "Only for the latest build.", source: "https://example.org/readme",
  sourceLabel: "Manual", version: "", observed: "2026-05-01", expires: "2026-06-01", guide: false,
  details: [], kind: "documented",
} };
const approval = { action: "approve", revision: 1, scope, reason: "Reviewed the source." };
const post = (command: unknown, site = "same-origin") => POST(new Request(url, { method: "POST",
  headers: { "Content-Type": "application/json", "sec-fetch-site": site }, body: JSON.stringify(command) }));
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  mock.auth.mockResolvedValue({ session: { user: { id: "editor" } } });
  mock.find.mockResolvedValue(transition(null, draft, "author", now));
  mock.game.mockResolvedValue({ slug: "foo" });
  mock.update.mockResolvedValue({ modifiedCount: 1 });
});
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });
it("requires an authorized session and same-site JSON before touching records", async () => {
  expect((await post(draft, "cross-site")).status).toBe(403);
  mock.auth.mockResolvedValue({ error: new Response(null,{ status:403 }) });
  expect((await post(draft)).status).toBe(403);
  expect((await GET(new Request(url))).status).toBe(403);
  expect(mock.find).not.toHaveBeenCalled();
});
it("refuses missing parents and concurrent writes without invalidating live pages", async () => {
  mock.game.mockResolvedValueOnce(null);
  expect((await post(approval)).status).toBe(400);
  mock.update.mockResolvedValueOnce({ modifiedCount: 0 });
  expect((await post(approval)).status).toBe(409);
  mock.find.mockResolvedValueOnce(null);
  mock.update.mockRejectedValueOnce({ code: 11000 });
  expect((await post(draft)).status).toBe(409);
  expect(mock.invalidate).not.toHaveBeenCalled();
});
it("writes one revision and invalidates the affected pages after approval", async () => {
  expect((await post(approval)).status).toBe(200);
  expect(mock.update.mock.calls[0][0]).toEqual({ _id: "foo:game:foo:fixes:All", revision: 1 });
  expect(mock.update.mock.calls[0][1]).toMatchObject({ $set: { revision: 2, live: { reviewer: "editor" } }, $unset: { draft: 1 } });
  expect(mock.invalidate).toHaveBeenCalledWith(["foo"]);
  for (const path of ["/games/foo","/games/foo/fixes","/games/foo/markdown","/sitemaps/games.xml"])
    expect(mock.path).toHaveBeenCalledWith(path);
});
