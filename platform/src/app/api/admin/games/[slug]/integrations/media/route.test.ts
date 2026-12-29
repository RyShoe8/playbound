import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), auth: vi.fn(), view: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { findOne: db.read, updateOne: db.write } }));
vi.mock("@/lib/models/Edition", () => ({ default: { findOne: db.read, updateOne: db.write } }));
vi.mock("@/lib/requireAdmin", () => ({ requireAdminSession: db.auth, requireAdminViewSession: db.view }));
vi.mock("@/lib/revalidateCatalog", () => ({ revalidateCatalog: vi.fn() }));
vi.mock("@/lib/integrations/overlay", () => ({ invalidateCatalogIntegrations: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
import reviewed from "@/lib/artwork/reviewedMedia.json";
import { GET, PATCH } from "./route";

const id = "1234567890abcdef12345678";
const context = { params: Promise.resolve({ slug: "demo" }) };
const endpoint = "https://playbound.club/api/admin/games/demo/integrations/media";
const select = { kind: "select", wide: 0, poster: -1 };
const request = (body: object) => PATCH(new Request(endpoint, { method: "PATCH", body: JSON.stringify(body) }), context);
const preview = (query = "") => GET(new Request(endpoint + query), context).then(r => r.json());
const shots = ["/games/demo/first.jpg", "/games/demo/second.jpg"];
let doc: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  db.auth.mockResolvedValue({});
  db.view.mockResolvedValue({});
  doc = { _id: id, slug: "demo", title: "Demo", status: "testing", screenshots: shots };
  db.read.mockImplementation(() => ({ select: () => ({ lean: async () => doc }) }));
  db.write.mockImplementation(async (_, update) => {
    Object.assign(doc, JSON.parse(JSON.stringify(update.$set)));
    return { matchedCount: 1 };
  });
});

it("requires write access, rejects arbitrary URLs, invalid indices and stale revisions", async () => {
  const { revision } = await preview();
  db.auth.mockResolvedValueOnce({ error: new Response(null, { status: 403 }) });
  expect((await request({ revision, change: select })).status).toBe(403);
  expect((await request({ revision, change: { ...select, wide: "https://example.org" } })).status).toBe(400);
  expect((await request({ revision, change: { ...select, wide: 2 } })).status).toBe(400);
  doc.screenshots = shots.slice().reverse();
  expect((await request({ revision, change: select })).status).toBe(409);
  expect(db.write).not.toHaveBeenCalled();
});
it("restores a previous selection without a publication or gallery write", async () => {
  const { revision } = await preview();
  expect((await request({ revision, change: select })).status).toBe(200);
  const current = await preview();
  expect(current).toMatchObject({ undo: true, wide: 0 });
  expect((await request({ revision: current.revision, change: { kind: "undo" } })).status).toBe(200);
  expect(await preview()).toMatchObject({ undo: false, wide: -1 });
  expect(doc).toMatchObject({ status: "testing", screenshots: shots, mediaLayout: null });
  expect(Object.keys(db.write.mock.calls[0][1].$set).sort()).toEqual(["adminUpdatedAt", "mediaLayout", "mediaUndo"]);
});
it("previews the corrected gallery and still compares the stored originals when saving", async () => {
  const slug = "risk-of-rain-2";
  const row = reviewed.games[slug];
  const ctx = { params: Promise.resolve({ slug }) };
  doc = { _id: id, slug, title: row.title, steamAppId: row.product, status: "published",
    coverImage: row.cover.from, screenshots: row.gallery.from };
  const current = await (await GET(new Request(endpoint), ctx)).json();
  expect(current.shots).toEqual(row.gallery.to);
  const response = await PATCH(new Request(endpoint, { method: "PATCH",
    body: JSON.stringify({ revision: current.revision, change: select }) }), ctx);
  expect(response.status).toBe(200);
  expect(db.write.mock.calls[0][0]).toMatchObject({ coverImage: row.cover.from, screenshots: row.gallery.from });
  expect(doc.mediaLayout).toMatchObject({ cover: row.cover.to, wide: row.gallery.to[0] });
  expect(doc.screenshots).toEqual(row.gallery.from);
});

it("offers only the reviewed edition's images and retires them if its gallery changes", async () => {
  const slug = "risk-of-rain-2";
  const row = reviewed.editions["risk-of-rain-2/alloyed-collective"];
  const ctx = { params: Promise.resolve({ slug }) };
  doc = { _id: row.id, gameSlug: slug, slug: "alloyed-collective", name: row.title,
    status: "active", visibility: "public", branding: { screenshots: [] } };
  const get = async () => (await GET(new Request(endpoint + "?editionId=" + row.id), ctx)).json();
  const current = await get();
  expect(current.shots).toEqual(row.screenshots);
  doc.branding = { screenshots: shots };
  expect((await get()).shots).toEqual(shots);
  const response = await PATCH(new Request(endpoint, { method: "PATCH",
    body: JSON.stringify({ editionId: row.id, revision: current.revision, change: select }) }), ctx);
  expect(response.status).toBe(409);
  expect(db.write).not.toHaveBeenCalled();
});

it("binds the edition to its game and refuses a concurrent write", async () => {
  doc = { _id: id, slug: "alt", name: "Alt", branding: { screenshots: shots }, status: "active" };
  const { revision } = await preview("?editionId=" + id);
  expect(db.read).toHaveBeenCalledWith(expect.objectContaining({ gameSlug: "demo", _id: id }));
  db.write.mockResolvedValueOnce({ matchedCount: 0 });
  expect((await request({ editionId: id, revision, change: select })).status).toBe(409);
  expect(db.write.mock.calls[0][0]).toMatchObject({ gameSlug: "demo", _id: id, "branding.screenshots": shots });
});
